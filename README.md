# VClookup

VClookup is a browser-based tool for comparing single-stage vapor compression heat pumps. Choose a refrigerant and operating temperatures, inspect the cycle on pressure–enthalpy and temperature–entropy diagrams, and find the high-side pressure that maximizes heating COP.

[Open VClookup on GitHub Pages](https://bartutuncay.github.io/VClookup/) · [Engineering guide](docs/engineering.md) · [Publish on GitHub Pages](docs/github-pages.md)

![VClookup showing a transcritical CO₂ cycle, linked P–h and T–s plots, and four state points](docs/preview.png)

## Try the CO₂ example

1. Open **Cycle analysis** and select **Reset**. The example uses a 10 °C source, a 35 °C sink and a 3 K gas cooler outlet approach.
2. With **Maximize COP** selected, the model should report **95.0 bar absolute** and a **heating COP of 3.420**. Open **Pressure sweep** to see the peak and the range that meets the design limits.
3. Reduce **Max. power** from 25 to 18 kW. Observe how the selected pressure changes when compressor power limits the design.
4. Open **Optimize** to compare 20 refrigerants and four cylinder bores. Select **View** to inspect a candidate or **Export CSV** to save the comparison.

The example is a model check. Equipment selection requires independent verification of compressor performance, exchanger behavior and operating limits.

## Run locally

Download and extract the repository, then open `index.html` in a modern browser with JavaScript and WebAssembly enabled. Keep the scripts and `assets/` together. The bundled CoolProp engine runs locally. No package installation, API key or backend is required.

## Publish

In [Settings → Pages](https://github.com/bartutuncay/VClookup/settings/pages), select **Deploy from a branch**, choose **main** and **/(root)**, then save. The [deployment guide](docs/github-pages.md) covers the first deployment, updates, forks and troubleshooting.

## Repository layout

| File | Purpose |
| --- | --- |
| [index.html](index.html), [style.css](style.css) | Page layout and styling |
| [app.js](app.js) | Controls, state inspection, comparisons and CSV export |
| [model.js](model.js) | Refrigerant states, pressure search and design ranking |
| [charts.js](charts.js) | SVG diagrams and sensitivity curves |
| `engine.js` | CoolProp WebAssembly engine and loader |
| `data.js` | Optional reference tube data |
| [assets/](assets/) | Font, symbol and third-party licenses |

## License

VClookup is distributed under the [MIT license](LICENSE). The bundled [CoolProp](assets/CoolProp-LICENSE.txt), [Inter](assets/Inter-LICENSE.txt) and [Lucide](assets/Lucide-LICENSE.txt) components carry their own license notices.
