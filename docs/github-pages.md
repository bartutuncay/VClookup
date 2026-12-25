# Publishing VClookup on GitHub Pages

[README](../README.md) · [Engineering guide](engineering.md)

The repository root is the finished website. GitHub Pages can serve it directly from `main`. The empty [`.nojekyll`](../.nojekyll) file tells Pages to serve the static files without Jekyll processing. The `docs/` directory contains Markdown guides for readers on GitHub. Selecting it as the publishing source would leave out the application.

## First deployment

1. Confirm that `index.html`, `style.css`, the six JavaScript files, `assets/` and `.nojekyll` are present on the remote `main` branch. Keep the files extracted and at the same relative paths.
2. Open [VClookup’s Pages settings](https://github.com/bartutuncay/VClookup/settings/pages). For a fork, open **Settings → Pages** in your own repository. You need permission to configure Pages. With GitHub Free the repository must be public.
3. Under **Build and deployment**, choose **Deploy from a branch**. Select **main** and **/(root)**, then **Save**.
4. Check the [Actions runs](https://github.com/bartutuncay/VClookup/actions) for the Pages deployment. After it succeeds, return to **Settings → Pages** and click **Visit site**. GitHub notes that publication can take up to ten minutes.

The expected project URL is [bartutuncay.github.io/VClookup/](https://bartutuncay.github.io/VClookup/). A fork normally uses `https://<owner>.github.io/<repository>/`. Keep the repository name and capitalization in the URL. If you fork or rename the project, update the links in the README and this guide.

GitHub documents [branch publishing and permissions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [static site setup and deployment timing](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

## Check the deployment

| Check | Expected result |
| --- | --- |
| Open the project URL and choose **Reset** | R744 · CO₂, 95.0 bar absolute, heating COP 3.420 |
| Select **Both** | P–h and T–s plots appear with four numbered points each |
| Open **Pressure sweep** | A curve peaks near 95 bar |
| Visit [Optimize](https://bartutuncay.github.io/VClookup/#optimize) and refresh | The comparison opens without a 404 |
| Select **Export CSV** | The browser downloads the current results |

## Updates

After setup, pushes to the publishing branch trigger a new Pages deployment. Check the diff before pushing because the publishing source includes the repository root. Keep private data, credentials, original notebooks and build archives outside it.

Use relative URLs such as `assets/inter-latin-wght-normal.woff2` and `style.css` for local resources. A path such as `/style.css` skips the project directory. Navigation uses `#simulator`, `#optimize` and `#guide`, so each view loads through the same HTML entry point.

## Troubleshooting

- **404 or README at the site URL** — Check the Pages source, the project URL and the exact lowercase filename `index.html` at the branch root. Confirm that the latest deployment succeeded.
- **Stuck on “Loading the CoolProp property engine…”** — Open the browser’s Network panel and reload. Check that `engine.js` returns JavaScript with a successful response. It contains the WebAssembly binary and is about 8.8 MB before compression. A separate `.wasm` request is unnecessary. Verify that JavaScript and WebAssembly are enabled.
- **Missing styles or fonts** — Check filename capitalization and relative paths in `index.html` and `style.css`. Confirm that the full `assets/` directory was pushed.
- **An older version still appears** — Compare the commit in the successful Pages run with the latest commit on `main`, then hard-refresh the browser.
- **Pages settings unavailable** — Check repository permissions, account plan and any organization policy that restricts Pages.
