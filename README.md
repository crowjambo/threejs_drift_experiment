# Vaidotai • BMW E46 v1.1.0

**Play in the browser:** https://crowjambo.github.io/threejs_drift_experiment/ (the first load downloads about 85 MB). Every push to `main` rebuilds the site with `.github/workflows/pages.yml`.

To run it locally, use `npm ci`, `npm run build` and then the steps below.

Double-click **Start Drive.command** on this Mac. Keep the Terminal window open while driving. To stop the local server, press Control+C in that window. The launcher uses the installed Python 3 and opens a loopback address in your browser. You can also run `python3 serve.py` from this folder. Use a desktop browser with WebGL 2 and a keyboard.

| Input | Action |
| --- | --- |
| W | Accelerate forward |
| A / D | Steer left / right. Release to centre the wheels. |
| S | Brake. Hold after stopping to reverse. |
| Space | Hold to lock the rear wheels. Release to restore rear drive. |
| T / Esc | Toggle live tuning / close panel |
| Restart | Return to the northeast lane on the railway bridge |

To start a slide, build speed with W, turn and briefly hold Space. Release Space and steer into the slide with the opposite key to catch it. The camera follows your direction of travel so you can see the rear step out. To see the lower road, take one of the ramps through the trees. The map covers 920 × 570 m. Invisible boundary walls keep the car on the map.

## Live tuning

Press T or click Live tuning. Changes apply while driving and save in the browser for this local address. Restart resets the car and keeps your settings. Restore defaults resets all ten sliders.

- The readout shows ground speed and steering angle against available angle. L and R show steering direction.
- Slide steering angle sets a minimum available range while Space is down. It also kicks in progressively between 5° and 17° of sideways slip. Set it to zero to keep the normal speed limit on steering angle.
- Countersteer speed controls how quickly you can reverse steering or steer against a slide. Try 400°/s if the default 320°/s feels slow. You still have to press the opposite key.
- Steering speed and return to centre control turn-in and release. Normal steering angle sets low-speed travel. Speed sensitivity defaults to 45%. Reduce it for more steering range at highway speeds.
- Engine power scales forward drive force. Front and rear grip adjust tyre traction independently.
- Sideways grip controls how quickly the tyres slow a sideways slide. Raise it above 100% for shorter slides or lower it for longer ones. The range is 50% to 140%. At 100% the car handles as before.

## How it drives

This build uses [Rapier for JavaScript](https://rapier.rs/docs/user_guides/javascript/getting_started_js/) with its [raycast vehicle controller](https://rapier.rs/docs/user_guides/javascript/vehicle_controller/) at 120 Hz. The controller applies drive force to the rear wheels and steers the front pair. The tyres have less grip on gravel and grass. The brakes put more force on the front axle. Each wheel has its own load, speed and slip estimate. Under power the rear tyres share their available grip between acceleration and cornering. Smoke clears after you lift. Skid marks remain until Restart or the mark buffer fills.

The 1,505 kg mass, 2.725 m wheelbase, five automatic gears and tyre response are simulation settings. The first two shifts occur near 52 and 99 km/h. Only A and D set steering direction. Maximum steering angle decreases with speed. Tight first-gear launches still produce extra rear wheelspin. The reference video guided tuning. These settings are estimates.

Kirtimų g. includes two staggered Baltoji Vokė bus bays, a raised crossing and the 106 roundabout. Take the village exit for the Krantinės shelter. The dedicated road collision model includes the two separate levels at each crossing. The browser build adds simple collision shapes for 10,277 trunks, plus roadside poles and railway masts. Small accessories and shrubs remain visual details. This is a silent single-car drive.

## Credits

The Cyber v3 car is based on the supplied BMW E46 model. The road comes from the accompanying Vaidotai Blender project. Road and track geometry includes [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Elevation comes from [ID Vilnius DTM 2022](https://opencity.idvilnius.lt/server/rest/services/Hosted/DTM_2022_WGS/ImageServer). Surface textures come from [Poly Haven](https://polyhaven.com/license). Confirm the car and municipal data reuse terms before distributing the project. The licences for Three.js and Rapier are in the licenses folder.
