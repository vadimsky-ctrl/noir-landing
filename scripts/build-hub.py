#!/usr/bin/env python3
"""Собрать дом бренда (HUB из hosts.env, noirvpn.org) из этого репозитория в клон vadimsky-ctrl/noirvpn-org.

Дом бренда держит английские страницы (их канонический адрес на HUB), а русские адреса переадресует на зеркало
с сохранением ?utm и #якоря: JS location.replace, без JS — meta refresh 0 (Google и Яндекс считают его постоянной
переадресацией). sitemap — только английские страницы, robots, llms.txt, CNAME=HUB. Тема 232818, 17.12.2026.

    ./scripts/build-hub.py           # собрать в ~/projects/noirvpn-org и показать git status
    ./scripts/build-hub.py --push    # собрать, закоммитить и выложить
"""
import os, pathlib, shutil, subprocess, sys

SRC = pathlib.Path(__file__).resolve().parent.parent
ENV = dict(l.split("=", 1) for l in (SRC / "scripts/hosts.env").read_text().splitlines()
           if l.strip() and not l.startswith("#") and "=" in l)
MIRROR, HUB = ENV["MIRROR"].strip(), ENV["HUB"].strip()
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
DST = pathlib.Path(ARGS[0] if ARGS else os.path.expanduser("~/projects/noirvpn-org"))
REPO = "https://github.com/vadimsky-ctrl/noirvpn-org.git"
# Русская страница -> (путь на зеркале, английская пара на HUB). Новая страница — сюда и в gen-sitemap.sh.
STUBS = {"index.html": ("/", "/en/"), "belye-spiski/index.html": ("/belye-spiski/", "/en/whitelists/")}
SKIP = {".git", "scripts", "README.md", "CNAME", "sitemap.xml", "robots.txt", "_config.yml"}

def git(*a, cwd=DST, **kw):
    return subprocess.run(["git", *a], cwd=cwd, check=True, text=True, **kw)

if not (DST / ".git").exists():
    git("clone", "-q", REPO, str(DST), cwd=None)
for key in ("user.name", "user.email"):   # глобального имени у бокса нет: берём у этого репозитория
    if subprocess.run(["git", "config", key], cwd=DST, capture_output=True).returncode:
        val = subprocess.run(["git", "config", key], cwd=SRC, capture_output=True, text=True).stdout.strip()
        if val:
            git("config", key, val)
for p in DST.iterdir():
    if p.name != ".git":
        shutil.rmtree(p) if p.is_dir() else p.unlink()
for p in SRC.iterdir():
    if p.name not in SKIP:
        shutil.copytree(p, DST / p.name) if p.is_dir() else shutil.copy2(p, DST / p.name)

for rel, (rp, ep) in STUBS.items():
    to = f"https://{MIRROR}{rp}"
    (DST / rel).parent.mkdir(parents=True, exist_ok=True)
    (DST / rel).write_text(f"""<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Noir VPN</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="{to}">
<script>location.replace("{to}" + location.search + location.hash);</script>
<meta http-equiv="refresh" content="0; url={to}">
</head>
<body>
<p>Русская версия сайта: <a href="{to}">{MIRROR}</a> · English: <a href="https://{HUB}{ep}">{HUB}{ep}</a></p>
</body>
</html>
""", encoding="utf-8")

(DST / "CNAME").write_text(HUB + "\n")
(DST / "_config.yml").write_text("exclude:\n  - README.md\n")   # README в репозитории, не на сайте
(DST / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: https://{HUB}/sitemap.xml\n")
(DST / "sitemap.xml").write_text(subprocess.run([str(SRC / "scripts/gen-sitemap.sh"), "hub"], check=True,
                                                capture_output=True, text=True).stdout)
(DST / "README.md").write_text(
    f"# {HUB}: дом бренда Noir\n\nСобирается из `vadimsky-ctrl/noir-landing` скриптом `scripts/build-hub.py`. Руками не "
    f"править: следующая сборка сотрёт. Русская версия живёт на зеркале https://{MIRROR}/, русские адреса здесь ведут туда.\n",
    encoding="utf-8")

src_sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=SRC, capture_output=True, text=True).stdout.strip()
git("add", "-A")
if "--push" in sys.argv:
    if subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=DST).returncode:
        git("commit", "-q", "-m", f"Сборка из noir-landing {src_sha}: зеркало {MIRROR}")
        git("push", "-q", "origin", "HEAD:main")
        print(f"{HUB}: выложено (noir-landing {src_sha}, зеркало {MIRROR})")
    else:
        print(f"{HUB}: без изменений")
else:
    git("status", "--short")
