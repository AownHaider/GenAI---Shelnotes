"""Create or update the ShelfNotes (group 9) workflows on an n8n instance through the
public API, optionally activating them.

  python3 scripts/n8n/deploy.py n8n/ [--activate] [--dry-run] [--only health]

Each local workflow is matched to a live one by, in order: its own name ("G09 ..."), its old
name ("ShelfNotes v2 - ..."), then the webhook path of its Webhook node. A match is updated
in place, which also renames it, so webhook paths never clash with a duplicate. Only
workflows named "G09 ..." or "ShelfNotes v2 ..." are ever touched; the course's other
workflows are left alone.

The API key goes in the X-N8N-API-KEY header (set N8N_API_KEY; in the development
container the proxy adds it). --dry-run prints what would happen and changes nothing.
"""
import json, os, subprocess, sys, pathlib

API = os.environ.get("N8N_API", "https://n8n.devplusops.com/api/v1").rstrip("/")
KEY = os.environ.get("N8N_API_KEY")

# Names the workflows had before the course asked for the group number first.
OLD_NAMES = {
    "G09 Fieldwork batch": "ShelfNotes v2 - Fieldwork batch",
    "G09 Analyse study": "ShelfNotes v2 - Analyse study",
    "G09 Ask your market": "ShelfNotes v2 - Ask your market",
    "G09 Score real shopper": "ShelfNotes v2 - Score real shopper",
    "G09 Synthetic vs real": "ShelfNotes v2 - Synthetic vs real",
}
OURS = ("G09 ", "ShelfNotes v2")

def call(method, path, body=None):
    cmd = ["curl", "-s", "-m", "120", "-X", method, API + path, "-H", "Content-Type: application/json"]
    if KEY: cmd += ["-H", "X-N8N-API-KEY: " + KEY]
    if body is not None: cmd += ["--data-binary", "@-"]
    out = subprocess.run(cmd, input=json.dumps(body).encode() if body is not None else None, capture_output=True).stdout
    try: return json.loads(out or b"{}")
    except json.JSONDecodeError: return {"raw": out[:300].decode(errors="replace")}

def hook_paths(wf):
    return {n["parameters"].get("path") for n in wf.get("nodes", []) if n.get("type") == "n8n-nodes-base.webhook" and n.get("parameters", {}).get("path")}

def main():
    src = pathlib.Path(sys.argv[1])
    activate, dry = "--activate" in sys.argv, "--dry-run" in sys.argv
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    live = [w for w in call("GET", "/workflows?limit=250").get("data", []) if w["name"].startswith(OURS)]
    by_name = {w["name"]: w for w in live}
    for f in sorted(src.glob("shelfnotes-v2-*.json")):
        if only and only not in f.name: continue
        wf = json.loads(f.read_text())
        if not wf["name"].startswith(OURS) or "LLM batch" in wf["name"]: continue
        body = {k: wf[k] for k in ("name", "nodes", "connections", "settings")}
        match = by_name.get(wf["name"]) or by_name.get(OLD_NAMES.get(wf["name"], ""))
        if not match:
            paths = hook_paths(wf)
            match = next((w for w in live if paths & hook_paths(w)), None)
        if dry:
            print(("UPDATE " + match["id"] + (" (rename from '" + match["name"] + "')" if match["name"] != wf["name"] else "")) if match else "CREATE", "->", wf["name"])
            continue
        if match:
            wid = match["id"]
            if match.get("active"): call("POST", f"/workflows/{wid}/deactivate")
            res = call("PUT", f"/workflows/{wid}", body)
        else:
            res = call("POST", "/workflows", body)
            wid = res.get("id")
        if not wid or "message" in res and "id" not in res:
            print("FAILED", wf["name"], res); continue
        msg = ""
        if activate:
            a = call("POST", f"/workflows/{wid}/activate")
            msg = "active" if a.get("active") else f"activation failed: {a.get('message', a)}"
        print(wid, wf["name"], msg)

main()
