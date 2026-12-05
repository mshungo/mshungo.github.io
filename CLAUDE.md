# Rules for this repository

- Deploying = pushing/merging to the branch GitHub Pages serves. Before every push or merge, show the user a preview and get explicit approval:
  1. `python3 _build/build.py`
  2. Serve: `python3 -m http.server 8000 --bind 127.0.0.1` (background).
  3. `node _build/screenshots.js <scratchpad>/preview http://localhost:8000 [bootstrap.min.css]`
     - If cdnjs is unreachable, get Bootstrap 4.5.2 via `npm pack bootstrap@4.5.2` and pass `package/dist/css/bootstrap.min.css` as the 3rd argument.
  4. Send the screenshots to the user (desktop + mobile, every page) and state what changed.
  5. Push only after the user approves.
- Edit content only in `_build/site.json` (and `_build/build.py` for structure); never hand-edit generated HTML.
- Do not invent research records, affiliations or translations of titles; mark unverified items to the user.
