# 🛡️ LinkedIn Smart Shield

A Chrome extension designed to protect users from creepy, unprofessional, flirty, or inappropriate messages on LinkedIn. It analyzes messaging threads using OpenAI GPT-4o-mini (with a strict fallback keyword engine) and alerts you if the sender matches a shared community blacklist.

---

## ✨ Features

- **🧠 AI message analysis**: Connects with OpenAI's `gpt-4o-mini` using a strict system prompt tailored to protect users by identifying personal, flirtatious, or inappropriate networking pretexts.
- **⚡ Fallback Keyword Engine**: Performs instant analysis using pre-defined rules if no API key is set.
- **🚨 Shared Community Database**: Integrates directly with a Firebase Realtime Database. Users can flag creeps, adding them to a shared registry.
- **🔒 Privacy First**: All participant profile handles are hashed locally using **SHA-256** (Web Crypto API) before querying or writing to the database. No raw profiles, names, or messages are ever shared.
- **⚙️ Configurable**: Easily change your OpenAI API Key or Database URL directly from the interface.

---

## 🛠️ Installation

1. Clone or download this repository:
   ```bash
   git clone https://github.com/YOUR_USERNAME/linkedin-smart-shield.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top right corner.
4. Click **Load unpacked** in the top left and select the `linkedin-smart-shield` directory.

---

## 🚀 How to Use

1. Go to any LinkedIn messaging page (e.g. `https://www.linkedin.com/messaging/thread/...`).
2. Click the **🛡️ Analyze Messages** floating button in the bottom right.
3. If using AI analysis for the first time, you will be prompted to enter your **OpenAI API Key** (this key is stored locally in your browser's secure storage and never shared).
4. View the result panel showing:
   - **Safety Score** (0-100)
   - **Label** (Professional, Suspicious, or Inappropriate)
   - **Detected Intent & Reason**
   - **Community Database Status** (Alerts you if this person has been reported by other users)
5. If the user is flagged as Suspicious or Inappropriate, you can click **🚨 Report to Community DB** to flag them for all users.

---

## ⚙️ Configuration & Custom Database

By default, the extension connects to a pre-configured database instance. To set up your own shared community database:

1. Create a free project in the [Firebase Console](https://console.firebase.google.com/).
2. Under **Build**, click **Realtime Database** and create a database instance.
3. Choose **Start in test mode** to allow public read/write rules (so the extension can query and report).
4. Copy the URL (e.g., `https://<your-project-id>-default-rtdb.asia-southeast1.firebasedatabase.app`).
5. In the extension results panel, click **🗄️ DB URL** at the bottom and paste your URL.

---

## 📁 File Structure

- [manifest.json](manifest.json): Extension configuration, declarations, and host permissions.
- [content.js](content.js): Main script handling DOM scraping, hashing, API calls, and UI overlays.
- [styles.css](styles.css): Clean, modern typography and visual aesthetics.
- [icon.png](icon.png): Extension branding assets.
