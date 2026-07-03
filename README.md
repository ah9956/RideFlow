# RideFlow 🚗

RideFlow is a comprehensive, full-stack ride-sharing platform designed to seamlessly connect riders and drivers. It features a robust custom-built MySQL database architecture, real-time ride polling, dynamic surge pricing, and an integrated digital wallet system. 

Developed as a database and web engineering project at FAST NUCES, this application handles complex state management across three distinct user roles: Riders, Drivers, and Administrators.

## ✨ Features

### 🧍‍♂️ Rider Portal
* **Live Ride Tracking:** Real-time polling tracks ride status and driver assignment without page reloads.
* **Smart Fare Estimation:** Calculates fares based on distance, duration, vehicle type, and time-based surge pricing algorithms.
* **Digital Wallet & Promos:** Top up balances, pay seamlessly via the built-in wallet, and apply dynamic promo codes.
* **Ride History & Ratings:** View past trips, review invoices, and rate drivers to maintain platform quality.

### 🚕 Driver Portal
* **Ride Management:** Accept incoming ride requests, update ride statuses (En Route, In Progress, Completed), and handle cash or wallet payments.
* **Earnings Dashboard:** Track daily net earnings, completed trips, and platform commission deductions.
* **Availability Toggle:** Switch between Online, Offline, and On Trip states.

### 🛡️ Admin Dashboard
* **Platform Analytics:** Track total revenue, user counts, pending rides, and payout requests.
* **Verification System:** Verify newly registered drivers and their vehicles before they can accept rides.
* **Promo Code Management:** Generate, toggle, and set usage limits for platform-wide discounts.

## 🛠️ Tech Stack

* **Frontend:** HTML5, CSS3, Vanilla JavaScript
* **Backend:** Node.js, Express.js
* **Database:** MySQL (Advanced implementation utilizing Stored Procedures, Triggers, Views, and Scheduled Events)
* **File Uploads:** Multer (for driver profile photos)

## 📸 Screenshots

| Sign In | Rider Dashboard |
| :---: | :---: |
| <img src="assets/Signin.png" width="400"> | <img src="assets/RiderPage.png" width="400"> |

| Driver Dashboard | Admin Dashboard |
| :---: | :---: |
| <img src="assets/DriverPage.png" width="400"> | <img src="assets/AdminPage.png" width="400"> |

*Check out the full application demo video in the `assets/Demo.mp4` file.*

## 🚀 Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/yourusername/RideFlow.git](https://github.com/yourusername/RideFlow.git)
   cd RideFlow

2. **Install dependencies:**

Bash
npm install express mysql2 cors multer
Database Setup:

Ensure you have MySQL installed and running locally.

Create a new database and import the schema from the database folder:

Bash
mysql -u root -p < database/rideflow_complete.sql
Note: The SQL file includes complex triggers and events. Ensure your MySQL event scheduler is turned ON.

3. **Configure Environment:**

Open server.js and update the MySQL connection parameters (user, password) to match your local database instance if they differ from the defaults.

4. **Run the Application:**

Bash
node server.js
The application will be running at http://localhost:3000.