# Contributing

Thanks for helping improve Matrix Studio.

1. Fork the repository and create a branch.
2. Serve the folder locally (`python3 -m http.server 8080`) and make your change.
3. Check it on a phone-sized window and a desktop window, in light and dark appearance.
4. Format with Prettier (`npx prettier --write "js/*.js" css/styles.css sw.js`); the settings are in `.prettierrc`.
5. If you added files, list them in `APP_FILES` in `sw.js` and bump `VERSION`.
6. Open a pull request describing what changed and why.

New themes and templates are very welcome: see "Customising" in the README.
