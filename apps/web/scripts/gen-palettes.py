#!/usr/bin/env python3
"""
gen-palettes.py - writes app/palettes.css, the color palettes the theme picker offers, from the base colors below.
Each palette sets every shadcn token for light and dark on [data-palette][data-mode], so the page root and the
settings previews use the same rules. It also prints WCAG contrast ratios for the pairs that carry text and fails
when 1 drops below its floor.  Run: python3 scripts/gen-palettes.py
"""
import pathlib, sys

# base colors per palette and mode: page bg, sidebar, card, popover, muted (menu focus), accent (hover), secondary,
# border, input, text, secondary text, primary and its text, ring, then status colors and their text
P = {
  "claude": {
    "light": dict(bg="#F6F5F0", side="#EFEDE6", card="#FCFBF8", pop="#FFFFFF", muted="#ECEAE2", acc="#E8E6DC",
      sec="#EFEDE6", border="#E2DFD5", input="#D6D3C8", fg="#2D2C28", mfg="#67665F", pri="#B85A3B", pfg="#FFFFFF",
      ring="#D97757", run="#2A6CC0", info="#6352C8", warn="#8F5C00", ok="#4A7A1E", bad="#BF3A30", pend="#7D7B74",
      remote="#2F7F75", sfg="#FFFFFF"),
    "dark": dict(bg="#262624", side="#1F1E1D", card="#2B2A28", pop="#31302D", muted="#363532", acc="#3B3A37",
      sec="#30302E", border="#3A3936", input="#46453F", fg="#E6E3DA", mfg="#A3A097", pri="#D97757", pfg="#1F1E1D",
      ring="#D97757", run="#74A6E8", info="#A196F0", warn="#DDA94A", ok="#93B862", bad="#E8705F", pend="#8F8C84",
      remote="#62B5AA", sfg="#1F1E1D"),
  },
  "claude-code": {
    "light": dict(bg="#F7F7F7", side="#F1F1F1", card="#FCFCFC", pop="#FFFFFF", muted="#ECECEC", acc="#E7E7E7",
      sec="#F0F0F0", border="#E1E1E1", input="#D6D6D6", fg="#1F1F1F", mfg="#666666", pri="#B85A3B", pfg="#FFFFFF",
      ring="#2370CD", run="#2370CD", info="#6352C8", warn="#8F5C00", ok="#1E7A2C", bad="#C2373A", pend="#7A7A7A",
      remote="#2F7F75", sfg="#FFFFFF"),
    "dark": dict(bg="#1C1C1C", side="#171717", card="#222222", pop="#282828", muted="#2C2C2C", acc="#313131",
      sec="#262626", border="#303030", input="#3B3B3B", fg="#E8E8E8", mfg="#A0A0A0", pri="#D97757", pfg="#171717",
      ring="#4C93E6", run="#5C9EEA", info="#A196F0", warn="#F0B43C", ok="#4CC25C", bad="#EC6767", pend="#8A8A8A",
      remote="#5FB3A8", sfg="#171717"),
  },
  "paper": {
    "light": dict(bg="#FFFCF0", side="#F2F0E5", card="#FFFDF6", pop="#FFFEF9", muted="#EDEBE0", acc="#E6E4D9",
      sec="#F2F0E5", border="#DAD8CE", input="#CECDC3", fg="#282726", mfg="#66655F", pri="#1E746D", pfg="#FFFCF0",
      ring="#24837B", run="#205EA6", info="#5E409D", warn="#8A5C00", ok="#5A700A", bad="#AF3029", pend="#7A7873",
      remote="#24837B", sfg="#FFFCF0"),
    "dark": dict(bg="#1C1B1A", side="#151413", card="#232221", pop="#282726", muted="#2D2C2A", acc="#343331",
      sec="#282726", border="#343331", input="#403E3C", fg="#CECDC3", mfg="#8F8D87", pri="#3AA99F", pfg="#100F0F",
      ring="#3AA99F", run="#5293CA", info="#8B7EC8", warn="#D0A215", ok="#879A39", bad="#E0675B", pend="#878580",
      remote="#3AA99F", sfg="#100F0F"),
  },
  "slate": {
    "light": dict(bg="#F6F8FA", side="#EFF2F5", card="#FFFFFF", pop="#FFFFFF", muted="#EAEEF2", acc="#E4E8ED",
      sec="#EFF2F5", border="#D8DEE4", input="#CBD2D9", fg="#1F2328", mfg="#59636E", pri="#0969DA", pfg="#FFFFFF",
      ring="#0969DA", run="#0969DA", info="#8250DF", warn="#9A6700", ok="#1A7F37", bad="#CF222E", pend="#6E7781",
      remote="#1B7C83", sfg="#FFFFFF"),
    "dark": dict(bg="#22272E", side="#1C2128", card="#2A3038", pop="#2D333B", muted="#323942", acc="#373E47",
      sec="#2D333B", border="#3D444D", input="#4B535D", fg="#C5D1DE", mfg="#9AA5B1", pri="#539BF5", pfg="#1C2128",
      ring="#539BF5", run="#539BF5", info="#B083F0", warn="#C69026", ok="#57AB5A", bad="#EE6E66", pend="#768390",
      remote="#39C5CF", sfg="#1C2128"),
  },
  "t3": {
    "light": dict(bg="#FCFCFC", side="#FAFAFA", card="#FFFFFF", pop="#FFFFFF", muted="#F4F4F5", acc="#F4F4F5",
      sec="#FAFAFA", border="#E4E4E7", input="#D4D4D8", fg="#18181B", mfg="#71717A", pri="#1B4ED8", pfg="#FFFFFF",
      ring="#1B4ED8", run="#2563EB", info="#7C3AED", warn="#B45309", ok="#047857", bad="#DC2626", pend="#71717A",
      remote="#0F766E", sfg="#FFFFFF"),
    "dark": dict(bg="#000000", side="#111111", card="#111111", pop="#161616", muted="#1A1A1A", acc="#1C1C1C",
      sec="#171717", border="#242424", input="#2C2C2C", fg="#F5F5F5", mfg="#A3A3A3", pri="#346BF1", pfg="#FFFFFF",
      ring="#346BF1", run="#60A5FA", info="#A78BFA", warn="#FBBF24", ok="#34D399", bad="#F87171", pend="#8A8A8A",
      remote="#2DD4BF", sfg="#000000"),
  },
}

def lum(h):
  """Returns the WCAG relative luminance of a #RRGGBB color."""
  c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
  c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

def cr(a, b):
  """Returns the WCAG contrast ratio of 2 colors."""
  la, lb = sorted((lum(a), lum(b)), reverse=True)
  return (la + 0.05) / (lb + 0.05)

# text pairs and their floors: body text 7 (AAA-ish comfort), secondary text and labels 4.5, solid fills 4.5
CHECKS = [("fg", "bg", 7), ("fg", "card", 7), ("fg", "side", 7), ("mfg", "bg", 4.5), ("mfg", "card", 4.5),
  ("mfg", "side", 4.5), ("mfg", "muted", 4.0), ("pfg", "pri", 4.5), ("run", "bg", 4.5), ("info", "bg", 4.5),
  ("warn", "bg", 4.5), ("ok", "bg", 4.5), ("bad", "bg", 4.5), ("sfg", "run", 4.0)]

out = ["/* Generated by scripts/gen-palettes.py - edit the colors there, not here. */"]
fails = []
for name, modes in P.items():
  for mode, c in modes.items():
    for a, b, floor in CHECKS:
      r = cr(c[a], c[b])
      print(f"{name:12} {mode:5} {a:>4}/{b:<6} {r:5.2f}{'  FAIL' if r < floor else ''}")
      if r < floor: fails.append(f"{name} {mode} {a}/{b} {r:.2f} < {floor}")
    mix = lambda col, pct, base="transparent": f"color-mix(in oklab, {col} {pct}%, {base})"
    v = {
      "background": c["bg"], "foreground": c["fg"], "card": c["card"], "card-foreground": c["fg"],
      "popover": c["pop"], "popover-foreground": c["fg"], "primary": c["pri"], "primary-foreground": c["pfg"],
      "secondary": c["sec"], "secondary-foreground": c["fg"], "muted": c["muted"], "muted-foreground": c["mfg"],
      "accent": c["acc"], "accent-foreground": c["fg"], "destructive": c["bad"], "destructive-foreground": c["sfg"],
      "success": c["ok"], "success-foreground": c["sfg"], "warning": c["warn"], "warning-foreground": c["sfg"],
      "info": c["info"], "info-foreground": c["sfg"], "running": c["run"], "running-foreground": c["sfg"],
      "pending": c["pend"], "pending-foreground": c["sfg"], "remote": c["remote"], "remote-foreground": c["sfg"],
      "archived": c["pend"], "archived-foreground": c["sfg"], "border": c["border"], "input": c["input"],
      "ring": c["ring"], "sidebar": c["side"], "sidebar-foreground": c["fg"], "sidebar-primary": c["pri"],
      "sidebar-primary-foreground": c["pfg"], "sidebar-accent": c["acc"], "sidebar-accent-foreground": c["fg"],
      "sidebar-border": c["border"], "sidebar-ring": c["ring"], "scrollbar-thumb": c["input"],
      "scrollbar-thumb-hover": c["mfg"], "scrollbar-track": c["bg"],
      "chart-1": mix(c["pri"], 35, c["bg"]), "chart-2": mix(c["pri"], 55, c["bg"]), "chart-3": mix(c["pri"], 75, c["bg"]),
      "chart-4": c["pri"], "chart-5": mix(c["pri"], 80, c["fg"]),
      "selection": mix(c["ring"], 28), "row-hover": mix(c["acc"], 70), "row-active": c["acc"],
    }
    out.append(f'\n[data-palette="{name}"][data-mode="{mode}"] {{\n  color-scheme: {mode};')
    out += [f"  --{k}: {val};" for k, val in v.items()]
    out.append("}")

# Kandev's own colors, copied from the :root and .dark blocks of globals.css so its preview matches the page
web = pathlib.Path(__file__).resolve().parent.parent
css = web.joinpath("app/globals.css").read_text()
for mode, head in (("light", "\n:root {"), ("dark", "\n.dark {")):
  body = css[css.index(head) + len(head):]
  body = body[:body.index("\n}")]
  decl = [l.strip() for l in body.splitlines() if l.strip().startswith("--") and ":" in l and "font" not in l]
  decl = [d for d in decl if not d.startswith(("--app-", "--radius", "--git-"))]
  out.append(f'\n[data-palette="original"][data-mode="{mode}"] {{\n  color-scheme: {mode};')
  out += [f"  {d}" for d in decl]
  out.append("  --selection: color-mix(in oklab, var(--primary) 25%, transparent);")
  out.append("  --row-hover: color-mix(in oklab, var(--muted) 70%, transparent);\n  --row-active: var(--muted);\n}")

web.joinpath("app/palettes.css").write_text("\n".join(out) + "\n")
if fails:
  print("contrast failures:\n  " + "\n  ".join(fails)); sys.exit(1)
