# MediSlot health features

The patient dashboard now includes these additional sections:

- **Medicine reminders:** create a medicine, dose, time and weekly repeat days; mark a dose as taken; request browser notifications; export a repeating `.ics` calendar event with an alert for import into a phone calendar.
- **Health records:** save dated prescription/report/allergy notes.
- **First aid & emergency:** concise general first-aid guidance and India's emergency number (112).
- **Nearby care:** open Google Maps searches for hospitals and pharmacies.
- **Daily wellness:** a simple daily water-glass log.

## Storage and notification limitations

Medicine schedules, dose status, health-record notes and the water log are saved in browser `localStorage` on the current device and browser. They are not uploaded to the backend or synchronized between devices. Avoid entering sensitive information on a shared device.

Browser notifications are checked while the MediSlot page is open. A browser-only website cannot guarantee an alarm after the browser is fully closed or the phone is locked. For phone-calendar alerts, use **Add to phone calendar** on a medicine row, then import the downloaded `.ics` file into the phone's calendar app and enable that calendar's notifications. A production-grade cross-device reminder service would need authenticated server storage, push subscriptions, a service worker, and push infrastructure; a native app is another option.

## Run

Backend:
```bash
cd medislot/backend
npm install
npm run setup
npm run dev
```

Frontend (a second terminal):
```bash
cd medislot/frontend
npm install
npm run dev
```

Open `http://localhost:5173/`.

## Before deployment

Run `npm run build` in `medislot/frontend`. Also configure PostgreSQL and production secrets before using real patient data. The included demo/in-memory setup is for development only.
