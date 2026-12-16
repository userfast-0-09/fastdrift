# 1. Rendering & HLSL Car Paint Shader Code

FastDrift v8 runs the [Three.js renderer](js/main.js) and [GLSL materials](js/finish.js) at both site entry points. The separate [HLSL paint function](engine/Finish.hlsli), [path integrator](engine/Transport.hlsl) and [indirect light reservoirs](engine/Indirect.hlsli) target a native compute renderer. No Unreal runtime or DXR device is embedded in the site.

## Surface model

The body shader intercepts Three r170 after the normal maps and before PhysicalMaterial lighting. The roof and body use the same material. Local positions follow the original body shell even when a hinge pivots. A 65 μm optical slab covers the pigment.

| Layer | Evaluation |
| --- | --- |
| Flake | Hash the refracted point in a 520 cells/m lattice. Tilt the normal in the local tangent frame. The native direct BRDF uses GGX distribution and height-correlated Smith visibility. The browser applies a prefiltered perturbation and a half-vector glint. |
| Pigment | Combine diffuse pigment with conductor reflection. Absorb light over the refracted incident and exit distances in HLSL. GLSL uses exit distance and the physical material's existing lighting. |
| Clear coat | Air to lacquer IOR 1.5 gives normal reflectance 0.04. A radially varying phase changes coat roughness around circular micro-scratches. Fade subpixel scratches by derivative footprint. |
| Rain | The film follows a first-order accumulation/drying ODE. Longitudinal and lateral velocity in body space drive drop motion. A blade sweep suppresses drops on the front window. The hood view keeps a second, persistent 768 × 384 optical mask and erases pixels between the previous and current blade angles. |
| Dirt | Each loaded wheel deposits dust or salt in proportion to travel speed and longitudinal slip. Rain accelerates soil pickup off the road and washes it off over time. Axle proximity and panel height determine coverage. |

The browser marches nine samples through the cloud layer, integrates transmittance and sunlight, and applies three projected samples of the same scrolling field to the road. It supplements the existing prefiltered sky map. The grade pass runs after tone mapping. [Screen-space reflection](js/reflections.js) reconstructs view-space points with inverse projection, rejects non-road-like slopes and heights, then takes up to 16 increasing steps. Off-screen misses retain the environment reflection. The height gate approximates the local road plane, so steep grades can lose reflections. Use high quality and press **N** on a dry track to test it.

## Compute interface

The scalar compute variant uses two-sided opaque triangle tests. The optional DXR variant uses inline ray queries. A single geometry per instance and matching triangle order are required. The host sets each instance ID to the first global face. Mesh vertices and camera are in metres, Y up. Supply nondegenerate faces and normalized directions.

| Register | Binding |
| --- | --- |
| t0, t1 | World-space faces, 48 bytes each, and 32-byte material records. Finish values 0, 1, 2 select diffuse, automotive and road. |
| t2, u4 | Previous and current linear HDR images. Ping-pong at the frame boundary. |
| t3 | Optional TLAS for FD_DXR. |
| b5 | Column-major inverse view projection, eye, sample index, sun direction, face count, linear solar radiance, bounce cap, pixel extent and film inputs in the declared order. |
| t6, u7 | Optional previous and current FD_GI reservoir arrays, 80 bytes per pixel per buffer. |

Dispatch ceil(width/8) × ceil(height/8) with 1–8 bounces. Insert a UAV write-to-read dependency before reusing the outputs. Clear frame index to zero when camera, scene, weather or lighting changes. The path estimator uses cosine-weighted diffuse directions, a specular branch, explicit solar visibility and Russian roulette after bounce three. The first-bounce FD_GI variant replaces the diffuse continuation with an area-domain candidate and up to three visibility-tested, normal- and distance-gated reservoirs from the preceding image. The estimator uses weight sum divided by selected target density and represented candidate count. Clamped history and rejection introduce bias. This is a static-view experiment, with no reprojection for moving geometry. The reservoir pair alone needs about 1.24 GiB at 3840 × 2160.

The following commands compile the portable compute variants with libshaderc. The DXR command requires a separate DXC toolchain and a DXR-capable host. A device, swapchain, engine plugin, acceleration structure builder and native scene uploader are outside the current repository.

```sh
python3 tools/compile_hlsl.py transport.spv
python3 tools/compile_hlsl.py --gi transport-gi.spv
dxc -T cs_6_5 -E main -D FD_DXR=1 -I engine engine/Transport.hlsl -Fo transport.dxil
```

# 2. C++ Vehicle Physics & Pacejka Tire Model Code

[Vehicle.hpp](engine/Vehicle.hpp) owns torque interpolation, dual/manual transmission, component dispatch and the five-link constraint solver. [Dynamics.hpp](engine/Dynamics.hpp) holds the simulation equations. The narrow generator in [kernel.py](tools/kernel.py) erases the types of its shared scalar subset and generates the [browser kernel](js/kernel.js). [Vehicle.js](js/vehicle.js) integrates four patches with the game's world, wheel spin and planar rigid body. It divides each rendered interval into equal steps no longer than 2 ms up to a 100 ms catch-up cap.

## Contact patch

In wheel coordinates, positive longitudinal slip drives and positive lateral slip produces an opposing force. Use a speed floor proportional to load, squared radius, step and inverse wheel inertia to regularize launch. The tire's reference load is the static corner load. All angles use radians. The tire law uses the Pacejka family of normalized load, camber and slip equations. Its coefficients are fictional tuning values. It does not import measured TIR files or implement a certified MF96 parameter set.

```text
d = (Fz - Fz0) / Fz0
kappa = (R omega - Vx) / Vref
alpha = atan(Vy / Vref)
phi(u) = B u - E (B u - atan(B u))
F0(u) = D sin(C atan(phi(u + Sh))) + Sv
B = K / max(1, C D)
G(u) = cos(C atan(phi(u + Sh))) / cos(C atan(phi(Sh)))
Fx = Fx0 Gx(alpha)
Fy = -(Fy0 Gy(kappa) + Svyk)
Pslip = max(0, Fx (R omega - Vx) - Fy Vy)
```

The two weighted forces share an elliptical limit. The aligning term uses pneumatic trail and residual camber moment. A two-node thermal network splits slip work between rubber, carcass and air. The pressure calculation converts cold gauge pressure to absolute pressure before multiplying by the Kelvin temperature ratio. The model assumes constant gas volume. Wear integrates dissipated work with an additional high-temperature term. Wetness, pressure, wear and temperature change the friction peak. A new run or recovery resets these state variables.

## Hardpoints and power

For each link, residual is half the difference between squared current and rest lengths. With prescribed travel, the unknowns are horizontal hub offsets and three upright rotations. Each Jacobian row contains the two horizontal displacement components and the cross product of the rotated hub arm with link displacement. Pivoted elimination solves the five equations. Paired outer joints define the wishbones. Independent rear joints define the multi-link axle. The two 22-pose tables cover −100 to +110 mm and are interpolated in the driving loop. Rack motion uses Ackermann steering. Dampers use separate compression and rebound coefficients. A progressive stop and axle bar redistribute load without adding net vertical force.

Clutch impulse takes the difference between shaft speed and mean driven-wheel speed times ratio. The effective inverse inertia is 1/Ie + ratio²/(2 Iw). The transfer clamps to the friction capacity, and DCT shift weights interpolate old and new clutches. The manual path opens one clutch before recoupling. Torque-vectoring adds opposite bias to the two outputs. The actuator tracks normalized turbine spool, boost in bar, throttle-closure venting, oil temperature and clutch dissipation. Stock torque curves are preserved at full rated boost. The W16 starts boosted. Other models use the garage turbo upgrade.

# 3. Interactive Parts & Deformation Architecture

| Control | Action |
| --- | --- |
| V or Auto | Open live telemetry and switches. The panel works on touch devices. |
| N, B, L | Toggle rain, wipers and adaptive headlights. Snow tracks retain their snow. |
| Z, X | Independent indicators. Enabling both flashes both sides. |
| 1, 2 | Left and right doors while stopped. |
| 3, 4, K | Hood, luggage compartment and folding roof while stopped. The open-wheel car has no enclosed cabin. |
| C | Cycle cameras, including the windshield mask in hood view. |
| Q, E, Shift | Downshift, upshift and clutch in manual mode. Select transmission in Asetukset. |
| R | Restore mechanical and visual state at the recovery point. |

[Coachwork](js/coachwork.js) assigns individual generated triangles to separate bone parents. Original positions and normals survive a reset. Four longitudinal/lateral crush zones accumulate absorbed work. For a closing normal speed v, the available energy is 0.5 m v² (1 − e²). Crush distance uses an initial 2.2 kJ threshold and a 245 kN force plateau. Contact impulse divided by 98 ms estimates peak force for the crack mask. Damage changes radiator cooling, wheel toe, wheel grip and driveline continuity. This approach approximates structural damage with permanent displacement. It has no deformable collision hull, detached glass bodies or continuous beam network. The six independently dimmed light sectors follow steering and test the current traffic positions. The cockpit reports oil temperature, boost, tire temperature, pressure, wear, shift mode, differential bias and absorbed energy.

## Audio

[Combustion](js/combustion.js) schedules pressure grains at RPM × cylinder count / 120. It uses preallocated buffers, cylinder-bank weighting, a filtered travelling wave with round-trip delay 2L/c, DC rejection and bounded output. The harmonic engine, exhaust EQ, valve and turbo layers remain available through [Web Audio](js/audio.js) if AudioWorklet cannot be initialized. Eight horizontal segment rays at 8 Hz estimate left and right reflection delays and density from collision geometry. Wide open areas return no early echoes. Walls produce feedback and high-frequency roll-off. The rays do not model ceilings, material-dependent diffraction or full three-dimensional tunnel propagation.

# 4. Frame-Time Budget & Optimization Pipeline

A 120 Hz display interval is 8.333 ms. The following limits are design targets. They exclude driver queuing and are not GPU measurements.

| Work | Target ms |
| --- | ---: |
| Input, physics, traffic, submission | 1.20 |
| Shadows, geometry and lighting | 3.35 |
| Sky, glass, rain and road reflections | 1.45 |
| Bloom, output and anti-aliasing | 1.35 |
| HUD and reserve | 0.98 |

The cockpit shows the last 180 frame intervals' p95, updated at roughly two-second intervals, and the actual drawing buffer dimensions. Optional dynamic resolution adjusts pixel ratio between 56% and 100% of the selected quality cap. At 56% each dimension, approximately 31% of the original pixels are shaded. Medium disables screen-space road tracing. Low bypasses the composer and cloud dome. Refresh rate, GPU throughput, traffic and browser scheduling still constrain FPS. Dynamic resolution can drop below native 4K.

The browser does not implement DLSS 3.7, FSR 3.1 frame generation, Nanite, Lumen or explicit asynchronous GPU queues. Those require a native renderer. In a native build, keep the HUD separate from scene color, provide depth and per-object motion vectors before upscaling, clear history after cuts, and time generated displays separately from actual input and simulation frames. On a compute queue, wait for depth and velocity before tracing and signal completion before compositing. A timestamp query around each queue and the wait determines whether overlap helps.

## Reproduction

Run at repository root with Node 24, Python 3 and a C++20 compiler. The shader checks also require libshaderc and a surfaceless EGL/GLES 3 driver.

```sh
g++ -std=c++20 -Wall -Wextra -Werror tools/geometry.cpp -o fd-links
./fd-links | python3 tools/links.py
python3 tools/kernel.py
g++ -O2 -std=c++20 -Wall -Wextra -Werror tests/native.cpp -o fd-native
./fd-native > fd-reference.txt
FD_REFERENCE=fd-reference.txt node --test tests/simulation.mjs
node tests/benchmark.mjs
python3 tools/validate_gl.py
python3 tools/compile_hlsl.py
python3 tools/compile_hlsl.py --gi
```

The v8 verification run passed 16 tests, including 1,500 shared-kernel steps, five cars on both tire compounds at 30/60/120 Hz, reverse, thermal effects, deformation, recovery and 48 kHz audio. The standalone 12,000-update CPU run on a flat surface reported 0.0116 ms median, 0.0793 ms p95 and 0.8660 ms p99. It excluded graphics, traffic and GPU work. DXR hardware execution and a native 4K GPU capture were not tested.

Technical references include the [TU/e combined slip equations](https://pure.tue.nl/ws/portalfiles/portal/151828238/0866066_Jesper_J.J._Hegeman.pdf#page=52), [Epic Path Tracer](https://dev.epicgames.com/documentation/en-us/unreal-engine/path-tracer-in-unreal-engine), [NVIDIA Streamline frame-generation inputs](https://github.com/NVIDIA-RTX/Streamline/blob/main/docs/ProgrammingGuideDLSS_G.md) and [AMD FidelityFX FSR 3](https://gpuopen.com/fidelityfx-super-resolution-3/).
