# VI-Fleet: GPS Simulator – Step-by-Step Guide

Follow these steps to register a simulator GPS device, configure its authentication token, send simulated GPS locations, and view the vehicle on the live map.

## Step 1: Start VI-Fleet

1. Open your VI-Fleet project.
2. Start the application and make sure the database is running.
3. Log in to VI-Fleet using your account.

## Step 2: Register a Simulator GPS Device

1. Navigate to **Transport → GPS Device Management**.
2. Click **Register Device** or **Add Device**.
3. Enter the device information:
   - **Device Name:** Simulator Truck 001
   - **Device Type:** SIMULATOR
   - **Device Identifier:** Enter a unique identifier if requested.
   - **Vehicle:** Select the vehicle you want to track.
4. Save/register the device.
5. Generate or obtain the device's authentication token.
6. Copy the token. You will need it in the next step.

**Important:** The token authenticates the simulator when it sends GPS locations to VI-Fleet.

## Step 3: Create the Token Configuration File

1. Open your VI-Fleet project folder in VS Code.
2. In the project root directory, create a new file named:

`moveet-tokens.local.json`



Your file should be located here:
```
vi-fleet/
├── app/
├── components/
├── lib/
├── prisma/
├── scripts/
├── moveet-tokens.local.json
├── package.json
└── ...
```

3. Open `moveet-tokens.local.json`.
4. Add the following content:
```
{
  "0": "vf_gps_SAMPLE_TOKEN_REPLACE_WITH_YOUR_REAL_TOKEN"
}
```

5. Replace the sample token with the actual token you copied when registering your GPS device.

For example, the structure should look like this:
```
{
  "0": "YOUR_GENERATED_DEVICE_TOKEN"
}
```

6. Save the file.

**Important token rules:**

- Keep the filename exactly `moveet-tokens.local.json`.
- Keep the file in the project root, not inside the `scripts` folder.
- Keep the "0" key as shown for this simulator configuration.
- Do not add spaces or line breaks inside the token.
- Never share your real token or commit this file to GitHub.

## Step 4: Verify the Token File Is Protected

Open your project `.gitignore` file and check that it contains:
```
moveet-tokens.local.json
```

This prevents your private device token from being committed to Git.

## Step 5: Run the GPS Simulator

1. Open the VS Code terminal.
2. Make sure you are inside the project directory:
```
cd C:\Users\Tesfa\vi-fleet
```

3. Run the simulator:
```
node .\scripts\gps-simulator.mjs --lat 9.0192 --lng 38.7525 --speed 35 --heading 90 --count 20 --interval 2000 --move
```

The simulator will start sending GPS location updates using the configured device credentials.

### What the command means

| Parameter         | Meaning                                    |
| ----------------- | ------------------------------------------ |
| `--lat 9.0192`    | Starting latitude                          |
| `--lng 38.7525`   | Starting longitude                         |
| `--speed 35`      | Simulated speed: 35 km/h                   |
| `--heading 90`    | Moving east                                |
| `--count 20`      | Send 20 GPS updates                        |
| `--interval 2000` | Wait 2 seconds between updates             |
| `--move`          | Move the simulated vehicle between updates |

Keep the terminal open while the simulator is running.

## Step 6: View the Vehicle on the Live Map

1. Return to the VI-Fleet application.
2. Navigate to **Transport → Live Tracking**.
3. Find the vehicle assigned to your simulator GPS device.
4. Select the vehicle.
5. View its latest GPS position on the map.
6. Watch the vehicle move as new GPS updates arrive.

The simulator sends 20 updates, with approximately 2 seconds between each update.

## Step 7: Troubleshooting

If the vehicle does not appear on the map, check:

- Is VI-Fleet running?
- Is PostgreSQL running and connected?
- Is the simulator GPS device registered?
- Is the device assigned to the correct vehicle?
- Did you copy the correct device token?
- Is `moveet-tokens.local.json` in the project root?
- Is the JSON file valid?
- Does the terminal show successful GPS submissions?

If you encounter an error, check the terminal output first.

---

**Important security reminder:** The token is a secret credential. Never upload `moveet-tokens.local.json` to GitHub, send it in screenshots, or share it publicly.



**Simulation reminder:** These are simulated GPS coordinates, not the actual physical location of a vehicle.