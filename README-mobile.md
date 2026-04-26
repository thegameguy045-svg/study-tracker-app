# Study Tracker Mobile App Setup

This project is now prepared to be wrapped as a mobile app using Capacitor.

## Prerequisites
- Install Node.js and npm
- For Android development: install Android Studio and Android SDK
- For iOS development: use macOS with Xcode

## Setup
1. Open a terminal in `StudyTrackerApp`
2. Run:
   ```bash
   npm install
   ```
3. Initialize Capacitor if needed:
   ```bash
   npx cap init study-tracker-app com.studytracker.app --web-dir .
   ```
4. Add Android support:
   ```bash
   npx cap add android
   ```
5. Add iOS support (macOS only):
   ```bash
   npx cap add ios
   ```

## Running the mobile app
- After installing the platform, copy the web assets:
  ```bash
  npx cap copy
  ```
- Open Android Studio:
  ```bash
  npx cap open android
  ```
- Open Xcode (macOS only):
  ```bash
  npx cap open ios
  ```

## Notes
- This app currently uses the existing web UI and task logic.
- For native mobile reminders, install Capacitor Local Notifications:
  ```bash
  npm install @capacitor/local-notifications
  npx cap sync
  ```
- Then build and run the app on your device/emulator.
