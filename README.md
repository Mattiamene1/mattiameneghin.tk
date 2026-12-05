# Personal website

[mattiameneghin.it](https://mattiameneghin.it)

Static site (HTML/CSS/JS, no server-side code). Pushes to `main` are deployed by `webhook.php`.

## Certifications

The Certifications section is built in the browser by `assets/js/certifications.js` from two files:

- `assets/data/credly.json`: public Credly badges of `mattia-meneghin`. **Do not edit by hand.**
  The GitHub Action `.github/workflows/update-credly.yml` refreshes it every day and commits only
  when something changed, so new Credly badges appear on the site automatically.
  To refresh it now: *Actions → Update Credly badges → Run workflow*, or run `node scripts/update-credly.mjs`.
- `assets/data/certifications.json`: certifications that are not on Credly (Microsoft Learn, Libraesva, Paessler, …).
  Add an entry there to show it; put the PDF in `assets/pdf/` and the badge image (optional) in `assets/img/badges/`.
  `vendorOrder` sets the order of the vendor carousels; new vendors are appended automatically.

To preview locally, serve the folder over HTTP (opening `index.html` as a file blocks the JSON requests), e.g.
`npx serve .` or `python -m http.server`.

This repo is public in order to make the webhook work.

## CV and cover letters

The PDFs linked in *Documents* are generated from the HTML sources in `cv-src/`
(`cv-en.html`, `cv-it.html`, `letter-en.html`, `letter-it.html`, shared style `print.css`).
Edit the HTML, then run `pwsh scripts/build-pdfs.ps1` (needs Microsoft Edge) to rebuild
`assets/pdf/ResumeMattia.pdf`, `CV-MeneghinMattia.pdf`, `PresentationLetter-EN.pdf` and `Lettera-Presentazione-IT.pdf`.
