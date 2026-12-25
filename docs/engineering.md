# VClookup engineering guide

[README](../README.md)

## Check feasibility first

Set the source and sink temperatures and cycle type. The count beside **Refrigerant** updates as VClookup checks all 20 fluids. Open it to review the cycle type or reason for exclusion for each fluid. Choose a row to inspect that refrigerant. The dropdown also groups the choices by feasibility and cycle type. Unavailable fluids remain selectable for diagnosis, and changing temperatures keeps the current selection.

The check uses the current approaches, superheat, subcooling, compressor model and pressure settings. For a transcritical pressure search, one valid cycle is enough to list the fluid as feasible. Before ruling it out, the solver checks the entire eligible 0.1 bar grid. Choosing the fluid runs the full COP optimization. In manual mode only the specified pressure is tested.

Expand the result below **Refrigerant** to see the selected fluid’s calculated temperatures and critical properties.

Before solving, VClookup checks that the sink is at least as warm as the source. Evaporation must be more than 0.001 K above the higher of the triple point and the model minimum, and more than 0.01 K below the critical temperature. Subcritical condensation must also stay more than 0.01 K below the critical temperature. In transcritical mode the gas cooler outlet must be within the fluid model range. Manual pressure must exceed critical pressure, and a search needs at least two pressure samples above it.

For example, force **Subcritical** with the default CO₂ inputs. The required 39 °C condensation temperature exceeds the 30.98 °C critical temperature. Lower the sink to 26.9 °C or below to clear this check, or restore **Automatic** to use a gas cooler.

**Feasible** means a cycle also passed the property and compressor checks. Capacity, power and optional tube limits are separate design tests. **Optimize** checks every refrigerant independently, even if the selected one fails. These calculations do not establish safe operating limits for equipment.

## Reproduce the default case

Choose **Reset** on the cycle analysis page. The example uses R744 (CO₂) with a 40 mm bore, specified isentropic efficiency of 72% and volumetric efficiency of 80%. The source is at 10 °C and the sink is at 35 °C. The evaporator approach is 2 K, superheat is 5 K and the gas cooler approach is 3 K.

The resulting evaporating temperature is 3 °C and the gas cooler outlet is 38 °C. The search covers 74–140 bar absolute with a minimum capacity of 5 kW and a maximum compressor power of 25 kW.

| Quantity | Calculated value |
| --- | ---: |
| Selected high-side pressure | 95.0 bar |
| Heating COP | 3.420 |
| Heating capacity | 70.51 kW |
| Compressor power | 20.61 kW |
| Heat absorbed | 49.89 kW |

These rounded results are a reproducibility check. The optimum depends on the assumed outlet temperature, efficiencies and limits.

## Follow the refrigerant

| State | Location | Calculation |
| --- | --- | --- |
| 1 | Compressor inlet | Evaporating pressure and suction temperature after superheat |
| 2 | Compressor discharge | High-side pressure and actual enthalpy rise from the specified efficiency |
| 3 | Condenser or gas cooler outlet | High-side pressure and sink temperature plus outlet approach |
| 4 | Expansion valve outlet | Evaporating pressure and the same enthalpy as state 3 |

The **P–h** plot uses logarithmic absolute pressure. Heat rejection and heat absorption follow constant-pressure paths. The ideal throttle follows a vertical constant-enthalpy line. On **T–s**, the dashed isentropic reference ends at ideal state 2s. The compression curve uses the same overall efficiency at each intermediate pressure.

The **Phase map** shows the liquid–vapor equilibrium boundary. Select a temperature on the map or enter a saturation temperature to compare liquid and vapor enthalpy, entropy and density. Both saturation states are independent of cycle feasibility.

## Select the operating regime

- **Subcritical** sets condensing temperature to sink temperature plus the hot-side approach and subcooling. The condenser path includes both saturation endpoints.
- **Transcritical** uses high-side pressure above the fluid’s critical pressure. Gas cooling follows the high-pressure isobar with no constant-temperature condensation plateau. The solver samples 96 equal enthalpy intervals.
- **Automatic** selects subcritical operation when the calculated condensing temperature is more than 0.01 K below critical. Otherwise it selects transcritical operation. Evaporation must remain subcritical.

## Interpret optimization results

**Maximize COP** searches in 0.1 bar increments above critical pressure within the selected interval. The model checks capacity and compressor power before selecting the best feasible pressure. If none meets both limits, the interface identifies the unconstrained peak. If the answer lies at a search bound, the peak may move when the interval changes.

**Manual** fixes the high-side pressure. Use **Pressure sweep** to compare COP, capacity and compressor power. On **Optimize**, each candidate uses the selected pressure control before the ranking criterion is applied. The table compares 20 refrigerants and four cylinder bores.

The optional reference tube check uses the original 96 °C condensation study for four fluids. It is available at a 20 °C source, integer sink temperatures of 20–93 °C, 2 K approaches, 2 K superheat, 1 K subcooling and the project compressor correlation. It does not apply to transcritical operation.

## Check the energy balance

With specific enthalpy in kJ/kg and mass flow in kg/s, the following rates are in kW.

- Compressor discharge enthalpy is `h₂ = h₁ + (h₂ₛ − h₁) / ηᵢₛ`.
- Compressor power is `ṁ (h₂ − h₁)`.
- Heating capacity is `ṁ (h₂ − h₃)`.
- Heat absorbed is `ṁ (h₁ − h₄)`, with `h₄ = h₃`.
- Heating COP equals heating capacity divided by compressor power.

Use **Export CSV** to check that heating capacity equals compressor power plus heat absorbed before rounding. The cycle export includes settings, state properties, sensitivity data and sampled paths. Export from **Optimize** to retain all 80 candidates and exclusion reasons.

## Assumptions and scope

[model.js](../model.js) uses CoolProp HEOS with each refrigerant’s default reference state. The compressor has four cylinders, a 39.3 mm stroke and 24.275 cycles per second. The project efficiency correlations are extrapolations outside the original study. Use specified efficiencies when suitable compressor data are available.

The model treats the external source and sink as isothermal reservoirs and neglects pressure losses, motor losses and auxiliary power. Estimated exchanger conductance sums heat rate divided by log-mean temperature difference across segments. Finite secondary flow and pinch constraints can change the predicted optimum. Search bounds are illustrative, and equipment selection requires separate engineering verification.
