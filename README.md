# Vaidotai • BMW E46 v1.1.0

**Play in the browser:** https://crowjambo.github.io/threejs_drift_experiment/ (the first load downloads about 85 MB). Every push to `main` rebuilds the site with `.github/workflows/pages.yml`.

To run it locally, use `npm ci`, `npm run build` and then the steps below.

Double-click **Start Drive.command** on this Mac. Keep the Terminal window open while driving. To stop the local server, press Control+C in that window. The launcher uses the installed Python 3 and opens a loopback address in your browser. You can also run `python3 serve.py` from this folder. Use a desktop browser with WebGL 2 and a keyboard.

| Input | Action |
| --- | --- |
| W | Accelerate forward |
| A / D | Steer left / right. Release to centre the wheels. |
| S | Brake. Hold after stopping to reverse. |
| Space | Pull the rear handbrake. Handbrake assist is off by default. |
| W + S | Hold both near a standstill to brake the front wheels and spin the rears. |
| T / Esc | Toggle live tuning / close panel |
| Drag across the game | Orbit the E46. Release to return to the chase camera. |
| Restart | Return to the northeast lane on the railway bridge |

To start a slide, build speed with W, turn and briefly hold Space. Release Space and steer into the slide with the opposite key to catch it. The camera follows your direction of travel so you can see the rear step out. To see the lower road, take one of the ramps through the trees. The map covers 920 × 570 m. Invisible boundary walls keep the car on the map.

## Live tuning

Press **T** to open the panel. The 56 controls apply live and save for this browser address. Restart keeps your tune. Double-click a slider to restore one value, choose **Reset group** for one tab or **Restore defaults** for the full setup. Previously saved settings take priority.

### Hold a power slide

The default tune has 45° slide steering, 100% differential lock and no traction control, drift assist or handbrake assist. Use short throttle inputs on launch to avoid excessive wheelspin. In a wide, open area, turn under power and countersteer as the rear steps out. Ease off the throttle and unwind the steering to straighten.

Drift assist increases lateral grip on spinning rear tyres during a controlled slide. With a target angle enabled it also adjusts countersteer and can reduce drive torque when the slide grows too steep. Target drift angle refers to the difference between where the car points and where it travels. Set it to 0° (Off) to disable angle corrections while keeping any rear grip assistance. With drift assist at 0%, the target has no effect.

### Tuning groups

| Tab | What to change |
| --- | --- |
| Drift | Increase differential lock to transfer more torque away from a spinning wheel. Lower traction control to allow more slip. Traction brake slows the faster rear wheel. Higher sideways grip shortens slides. |
| Engine | Engine power multiplies the torque curve. Peak torque sets its base. Launch speed sets the RPM floor under full throttle. Higher throttle response and release rates make keyboard inputs faster. |
| Gearing | Larger ratios multiply torque and shorten gears. The automatic uses road speed to decide shifts and avoids downshifts that would immediately trigger an upshift. |
| Steering | Set steering speed, return rate, normal lock and speed sensitivity. At zero Ackermann both front wheels steer equally. |
| Tyres | Adjust axle grip, peak slip, sliding friction and wheel mass. Longer relaxation distances make grip respond more gradually. |
| Brakes | Front bias splits the brake torque per side. Disable ABS to allow foot-brake lockup. Zero handbrake torque disables Space. |
| Suspension | Spring rates affect ride height. Compression and rebound resist suspension movement. Stiffer bars reduce roll and shift load toward the outside wheel. |
| Wheels | Watch load in newtons, signed longitudinal slip and each tyre’s state. The header shows speed, gear, RPM, steering request and limit, slide angle, pedals and drive torque reduction. |

## How it drives

The E46 runs a custom [Vehicle Fundamentals](https://vehicle-fundamentals.prototypeeverything.com/llms.txt) controller at 120 Hz. [Rapier](https://rapier.rs/docs/user_guides/javascript/getting_started_js/) handles rigid bodies, collision and wheel raycasts. Each suspension spring and damper responds to its own contact. Anti-roll bars couple the two wheels on each axle. The front wheels use Ackermann steering.

The five-speed automatic drives the rear wheels through a clutch and a limited-slip differential. Acceleration and cornering share the grip available at each tyre. Grass and gravel offer less grip. ABS limits foot braking as the wheels unload. Space disconnects drive and locks the rears. When enabled above 50 km/h, handbrake assist can ease a short pull to help you catch the slide. Keep holding Space for 1.5 seconds to override that assistance.

The 1,505 kg mass, 2.725 m wheelbase, 340 Nm peak torque at 3,500 rpm, 7,000 rpm limiter, gearing, suspension and tyre curves are simulation estimates. The first two shifts occur near 52 and 99 km/h. Only A and D choose steering direction. A tight full-throttle launch allows more wheelspin. Smoke clears after you lift. Skid marks remain until Restart or the mark buffer fills.

Kirtimų g. includes two staggered Baltoji Vokė bus bays, a raised crossing and the 106 roundabout. Take the village exit for the Krantinės shelter. The dedicated road collision model includes the two separate levels at each crossing. The browser build adds simple collision shapes for 10,277 trunks, plus roadside poles and railway masts. Small accessories and shrubs remain visual details. This is a silent single-car drive.

## Credits

The Cyber v3 car is based on the supplied BMW E46 model. The road comes from the accompanying Vaidotai Blender project. Road and track geometry includes [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Elevation comes from [ID Vilnius DTM 2022](https://opencity.idvilnius.lt/server/rest/services/Hosted/DTM_2022_WGS/ImageServer). Surface textures come from [Poly Haven](https://polyhaven.com/license). Confirm the car and municipal data reuse terms before distributing the project. The licences for Three.js and Rapier are in the licenses folder.
