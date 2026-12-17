"""Create or update the ShelfNotes v2 workflows on an n8n instance through the
public API (matched by workflow name), optionally activating them.

  N8N_API=https://n8n.example.com/api/v1 python3 scripts/n8n/deploy.py n8n/ [--activate]

The API key goes in the X-N8N-API-KEY header (set N8N_API_KEY; in the
development container the proxy adds it). Only workflows whose names start
with "ShelfNotes v2" are touched.
"""
import json, os, subprocess, sys, pathlib

API = os.environ.get("N8N_API", "https://n8n.devplusops.com/api/v1").rstrip("/")
KEY = os.environ.get("N8N_API_KEY")

def call(method, path, body=None):
    cmd = ["curl", "-s", "-m", "120", "-X", method, API + path, "-H", "Content-Type: application/json"]
    if KEY: cmd += ["-H", "X-N8N-API-KEY: " + KEY]
    if body is not None: cmd += ["--data-binary", "@-"]
    out = subprocess.run(cmd, input=json.dumps(body).encode() if body is not None else None, capture_output=True).stdout
    try: return json.loads(out or b"{}")
    except json.JSONDecodeError: return {"raw": out[:300].decode(errors="replace")}

def main():
    src = pathlib.Path(sys.argv[1])
    activate = "--activate" in sys.argv
    existing = {w["name"]: w for w in call("GET", "/workflows?limit=250").get("data", [])}
    for f in sorted(src.glob("shelfnotes-v2-*.json")):
        wf = json.loads(f.read_text())
        if not wf["name"].startswith("ShelfNotes v2"): continue
        if "LLM batch" in wf["name"]: continue
        body = {k: wf[k] for k in ("name", "nodes", "connections", "settings")}
        if wf["name"] in existing:
            wid = existing[wf["name"]]["id"]
            if existing[wf["name"]].get("active"): call("POST", f"/workflows/{wid}/deactivate")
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
