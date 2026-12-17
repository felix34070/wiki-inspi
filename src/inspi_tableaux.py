"""Tableaux (Pinterest-style boards): a `tableaux:` list in each note's frontmatter.

An image can sit in several tableaux; nothing is moved, so Obsidian links and moodboards keep
working. The ordered list of tableau names (including empty ones just created) lives in
<vault>/.wiki-inspi/tableaux.json. `projet:` (set by `inspi import --projet`) counts as a tableau:
the gallery shows it, and removing that tableau from a note drops the `projet:` line.
"""
from __future__ import annotations

import json
import os
import re
import unicodedata
from pathlib import Path

MAX_NAME = 60
MAX_PER_NOTE = 30
NOTE_DIRS = ("Library", "Inbox")
_FM = re.compile(r"\A---\n(.*?)\n---[ \t]*(?=\n|\Z)", re.DOTALL)


def clean_name(s: object) -> str:
    s = unicodedata.normalize("NFC", str(s or ""))
    s = "".join(" " if unicodedata.category(c)[0] == "C" else c for c in s)
    s = re.sub(r"[\[\]|#^\"\\]", "", s)  # no wiki-link / tag / YAML-quote syntax
    s = re.sub(r"-{3,}", "-", s)  # "---" would split the frontmatter for naive readers
    return re.sub(r"\s+", " ", s).strip()[:MAX_NAME].strip()


def clean_list(names) -> list[str]:
    out: list[str] = []
    for n in names or []:
        c = clean_name(n)
        if c and c.casefold() not in {o.casefold() for o in out}:
            out.append(c)
    return out[:MAX_PER_NOTE]


def _index(vault: Path) -> Path:
    return vault / ".wiki-inspi" / "tableaux.json"


def all_names(vault: Path) -> list[str]:
    try:
        data = json.loads(_index(vault).read_text(encoding="utf-8"))
        return clean_list(data if isinstance(data, list) else [])
    except (OSError, ValueError):
        return []


def _write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def remember(vault: Path, names) -> list[str]:
    cur = all_names(vault)
    known = {n.casefold() for n in cur}
    for n in clean_list(names):
        if n.casefold() not in known:
            cur.append(n)
            known.add(n.casefold())
    _write_atomic(_index(vault), json.dumps(cur, ensure_ascii=False, indent=1))
    return cur


def note_path(vault: Path, rel: str) -> Path:
    rel = str(rel or "")
    if not rel.endswith(".md") or rel.split("/", 1)[0] not in NOTE_DIRS:
        raise ValueError("not a Library/ or Inbox/ note")
    p = (vault / rel).resolve()
    root = vault.resolve()
    if not any(p.is_relative_to(root / d) for d in NOTE_DIRS) or not p.is_file():
        raise ValueError("unknown note")
    return p


def set_note(vault: Path, rel: str, names) -> list[str]:
    """Replace the note's tableaux. Returns the cleaned list written."""
    p = note_path(vault, rel)
    names = clean_list(names)
    text = p.read_text(encoding="utf-8")
    m = _FM.match(text)
    if not m:
        raise ValueError("note has no frontmatter")
    lines = m.group(1).split("\n")
    projet = None
    for ln in lines:
        if ln.startswith("projet:"):
            projet = ln.split(":", 1)[1].strip().strip('"')
    keep = [ln for ln in lines if not ln.startswith("tableaux:")]
    if projet and projet.casefold() not in {n.casefold() for n in names}:
        keep = [ln for ln in keep if not ln.startswith("projet:")]
    rest = [n for n in names if not (projet and n.casefold() == projet.casefold())]
    if rest:
        keep.append("tableaux: " + json.dumps(rest, ensure_ascii=False))
    new = "---\n" + "\n".join(keep) + "\n---" + text[m.end():]
    _write_atomic(p, new)
    remember(vault, names)
    return names


def of_note(fm: dict) -> list[str]:
    """Tableaux shown for a note: its `tableaux:` list plus its `projet:`."""
    raw = fm.get("tableaux") or []
    if isinstance(raw, str):
        raw = [raw]
    names = clean_list(raw if isinstance(raw, list) else [])
    pj = clean_name(fm.get("projet") or "")
    if pj and pj.casefold() not in {n.casefold() for n in names}:
        names.append(pj)
    return names


def rename(vault: Path, old: object, new: object) -> int:
    """Rename a tableau in every note that has it and in the index (same place in the list).
    Returns the number of notes changed. Refuses an empty name or one already used."""
    import inspilib as L

    old, new = clean_name(old), clean_name(new)
    if not old or not new:
        raise ValueError("empty name")
    if old.casefold() == new.casefold():
        return 0
    if new.casefold() in {n.casefold() for n in all_names(vault)}:
        raise ValueError(f"a tableau named {new} already exists")
    changed = 0
    for d in NOTE_DIRS:
        for p in sorted((vault / d).glob("*.md")):
            fm, _ = L.read_frontmatter(p)
            names = of_note(fm) if fm else []
            if old.casefold() in {n.casefold() for n in names}:
                set_note(vault, str(p.relative_to(vault)), [new if n.casefold() == old.casefold() else n for n in names])
                changed += 1
    idx, seen = [], set()
    for n in all_names(vault) or [old]:
        n = new if n.casefold() == old.casefold() else n
        if n.casefold() not in seen:
            idx.append(n)
            seen.add(n.casefold())
    if new.casefold() not in seen:
        idx.append(new)
    _write_atomic(_index(vault), json.dumps(idx, ensure_ascii=False, indent=1))
    if get_actif(vault)["nom"].casefold() == old.casefold():
        set_actif(vault, new)
    pl = load_planche(vault)
    for proj in pl.values():
        piles = proj.get("piles", {})
        for k in [k for k in piles if k.casefold() == old.casefold()]:
            piles[new] = piles.pop(k)
        order = proj.get("order", {})
        for k in [k for k in order if k.casefold() == old.casefold()]:
            order[new] = order.pop(k)
    _write_atomic(_planche_path(vault), json.dumps(pl, ensure_ascii=False))
    return changed


# The planche (hand sorting board) of each project: where each pile sits, which piles are hidden,
# the order of the images in a pile, the space between images. Membership itself is never stored
# here: a pile is a tableau, so it lives in the notes' `tableaux:` lists.
MAX_ORDER = 2000


def _planche_path(vault: Path) -> Path:
    return vault / ".wiki-inspi" / "planche.json"


def load_planche(vault: Path) -> dict:
    try:
        data = json.loads(_planche_path(vault).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _num(v, lo=-1e6, hi=1e6) -> float:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return 0.0
    return round(max(lo, min(hi, f)), 1) if f == f else 0.0


def save_planche(vault: Path, projet: object, data: object) -> dict:
    """Replace one project's planche. Keeps only known fields, cleaned."""
    projet = clean_name(projet)
    if not projet or not isinstance(data, dict):
        raise ValueError("bad planche")
    piles = {}
    for name, p in list((data.get("piles") or {}).items())[:200]:
        name = clean_name(name)
        if name and isinstance(p, dict):
            piles[name] = {"x": _num(p.get("x")), "y": _num(p.get("y")), "hidden": bool(p.get("hidden"))}
    order = {}
    for name, rels in list((data.get("order") or {}).items())[:200]:
        name = clean_name(name)
        if name and isinstance(rels, list):
            order[name] = [str(r)[:300] for r in rels[:MAX_ORDER] if isinstance(r, str)]
    rec = {"gap": int(_num(data.get("gap", 12), 0, 60)), "piles": piles, "order": order}
    all_ = load_planche(vault)
    all_[projet] = rec
    _write_atomic(_planche_path(vault), json.dumps(all_, ensure_ascii=False))
    return rec


# The active tableau: set by `inspi tableau-actif <name>` at the start of a veille, so the
# extension's Cosmos shortcut (Alt+Shift+C) files into it rather than into an old menu choice.
def _actif_path(vault: Path) -> Path:
    return vault / ".wiki-inspi" / "tableau-actif.json"


def set_actif(vault: Path, name: str) -> dict:
    """Set (or clear, with an empty name) the active tableau. Returns {"nom", "depuis"}."""
    import time

    nom = clean_name(name)
    rec = {"nom": nom, "depuis": int(time.time() * 1000)}
    p = _actif_path(vault)
    p.parent.mkdir(parents=True, exist_ok=True)
    _write_atomic(p, json.dumps(rec, ensure_ascii=False))
    if nom:
        remember(vault, [nom])
    return rec


def get_actif(vault: Path) -> dict:
    """{"nom": str, "depuis": epoch ms}; nom is "" when none is set or the file is unreadable."""
    try:
        rec = json.loads(_actif_path(vault).read_text(encoding="utf-8"))
        return {"nom": clean_name(rec.get("nom", "")), "depuis": int(rec.get("depuis") or 0)}
    except (OSError, ValueError, TypeError, AttributeError):
        return {"nom": "", "depuis": 0}
