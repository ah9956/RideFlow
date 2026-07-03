const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public'))); // NEW: Pointing to public folder
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'uploads')),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`)
});
const upload = multer({ storage });
if (!fs.existsSync(path.join(__dirname, 'uploads'))) fs.mkdirSync(path.join(__dirname, 'uploads'));

const connection = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '12345678',
  database: 'rideflow'
});


// const connection = mysql.createConnection({
//   host: '..............',
//   user: 'avnadmin',
//   password: '.................', // Highly recommend moving this to a .env file
//   database: 'RideFlow',
//   port: 19413,
  
//   // CRITICAL: Aiven will reject the connection without this block
//   ssl: {
//     ca: fs.readFileSync(path.join(__dirname, 'ca.pem')),
//     rejectUnauthorized: true
//   }
// });

connection.connect((err) => {
  if (err) console.error('DB connection error:', err.message);
  else {
    console.log('Connected to MySQL database');
    connection.query(`SHOW COLUMNS FROM Ride LIKE 'Payment_Method'`, (err, cols) => {
      if (!err && (!cols || cols.length === 0)) {
        connection.query(`ALTER TABLE Ride ADD COLUMN Payment_Method ENUM('Cash','Wallet','Card') NOT NULL DEFAULT 'Cash'`, (err) => {
          if (err) console.error('Failed to add Ride.Payment_Method column:', err.message);
          else console.log('Added Ride.Payment_Method column');
        });
      }
    });
  }
});


function Json_to_string(payload) {
  return JSON.stringify(payload);
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'No token provided' });
  const token = header.replace('Bearer ', '');
  try {
    req.user = JSON.parse(token);
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid token format' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Access denied' });
    next();
  };
}


const pages = ['login', 'signup-rider', 'signup-driver', 'rider-dashboard',
  'driver-dashboard', 'admin-dashboard', 'book-ride', 'ride-history',
  'driver-earnings', 'admin-users', 'admin-reports'];
pages.forEach(p => {
  app.get(`/${p}`, (req, res) => res.sendFile(path.join(__dirname, 'public', `${p}.html`))); // NEW
});
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html'))); // NEW


app.post('/api/auth/signup-rider', (req, res) => {
  const { full_name, email, phone, password, city } = req.body;
  if (!full_name || !email || !phone || !password)
    return res.status(400).json({ error: 'All fields required' });

  connection.query(
    `INSERT INTO User (Full_Name, Email, Phone, Password_Hash, Role) VALUES (?,?,?,?,'Rider')`,
    [full_name, email, phone, password],
    (err, result) => {
      if (err)
        return res.status(err.code === 'ER_DUP_ENTRY' ? 409 : 500)
          .json({ error: err.code === 'ER_DUP_ENTRY' ? 'Email already registered' : err.message });

      const userId = result.insertId;
      connection.query(
        `INSERT INTO Rider_Profile (User_Id, City) VALUES (?,?)`,
        [userId, city || 'Islamabad'],
        (err) => {
          if (err) return res.status(500).json({ error: err.message });
          connection.query(
            `SELECT Rider_Id FROM Rider_Profile WHERE User_Id=?`,
            [userId],
            (err, riders) => {
              if (err) return res.status(500).json({ error: err.message });
              const token = Json_to_string({ userId, role: 'Rider', email });
              res.json({ token, role: 'Rider', riderId: riders[0].Rider_Id, userId });
            }
          );
        }
      );
    }
  );
});

app.post('/api/auth/signup-driver', upload.single('profile_photo'), (req, res) => {
  const { full_name, email, phone, password, license_no, cnic, city,
          vehicle_make, vehicle_model, vehicle_year, vehicle_color,
          license_plate, vehicle_type } = req.body;
  if (!full_name || !email || !phone || !password || !license_no || !cnic)
    return res.status(400).json({ error: 'All fields required' });

  const photo = req.file ? `/uploads/${req.file.filename}` : null;

  connection.query(
    `INSERT INTO User (Full_Name, Email, Phone, Password_Hash, Role) VALUES (?,?,?,?,'Driver')`,
    [full_name, email, phone, password],
    (err, uRes) => {
      if (err) return res.status(409).json({ error: 'Email, CNIC, or License already registered' });
      const userId = uRes.insertId;

      connection.query(
        `INSERT INTO Driver (License_No, CNIC, Profile_Photo, City, User_Id) VALUES (?,?,?,?,?)`,
        [license_no, cnic, photo, city || 'Islamabad', userId],
        (err, dRes) => {
          if (err) return res.status(500).json({ error: err.message });
          const driverId = dRes.insertId;

          if (vehicle_make && vehicle_model) {
            connection.query(
              `INSERT INTO Vehicle (Make, Model, Year, Color, License_Plate, Vehicle_Type, Driver_Id) VALUES (?,?,?,?,?,?,?)`,
              [vehicle_make, vehicle_model, vehicle_year, vehicle_color, license_plate, vehicle_type || 'Economy', driverId],
              (err) => {
                if (err) return res.status(500).json({ error: err.message });
                finalizeDriver();
              }
            );
          } else {
            finalizeDriver();
          }

          function finalizeDriver() {
            const token = Json_to_string({ userId, role: 'Driver', email, driverId });
            res.json({ token, role: 'Driver', driverId, userId });
          }
        }
      );
    }
  );
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  if (email === 'admin' && password === 'admin') {
    const token = Json_to_string({ userId: 0, role: 'Admin', email: 'admin' });
    return res.json({ token, role: 'Admin', userId: 0, name: 'Admin' });
  }

  connection.query(
    `SELECT User_Id, Full_Name, Email, Password_Hash, Role, Status FROM User WHERE Email=?`,
    [email],
    (err, users) => {
      if (err) return res.status(500).json({ error: err.message });
      const user = users[0];
      if (!user || password !== user.Password_Hash)
        return res.status(401).json({ error: 'Invalid credentials' });
      if (user.Status !== 'Active')
        return res.status(403).json({ error: `Account ${user.Status}` });

      let extra = {};
      if (user.Role === 'Driver') {
        connection.query(`SELECT Driver_Id FROM Driver WHERE User_Id=?`, [user.User_Id], (err, d) => {
          if (!err && d[0]) extra.driverId = d[0].Driver_Id;
          sendResponse();
        });
      } else if (user.Role === 'Rider') {
        connection.query(`SELECT Rider_Id FROM Rider_Profile WHERE User_Id=?`, [user.User_Id], (err, r) => {
          if (!err && r[0]) extra.riderId = r[0].Rider_Id;
          sendResponse();
        });
      } else {
        sendResponse();
      }

      function sendResponse() {
        const token = Json_to_string({ userId: user.User_Id, role: user.Role, email: user.Email, ...extra });
        res.json({ token, role: user.Role, userId: user.User_Id, name: user.Full_Name, ...extra });
      }
    }
  );
});


app.get('/api/rider/profile', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(
    `SELECT u.Full_Name, u.Email, u.Phone, rp.Avg_Rating, rp.Rides_Taken,
            rp.Wallet_Balance, rp.City, rp.Rider_Id
     FROM Rider_Profile rp JOIN User u ON rp.User_Id=u.User_Id
     WHERE rp.User_Id=?`,
    [req.user.userId],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(results[0]);
    }
  );
});

app.post('/api/rider/book', authMiddleware, requireRole('Rider'), (req, res) => {
  const { pickup_address, dropoff_address, pickup_x, pickup_y, dropoff_x, dropoff_y,
          scheduled_time, fare, vehicle_type } = req.body;

  // Payment is always Wallet — promo codes are not applicable
  const payment_method = 'Wallet';

  if (!fare || parseFloat(fare) <= 0) {
    return res.status(400).json({ error: 'A valid fare amount is required.' });
  }

  connection.query(
    `SELECT rp.Rider_Id, rp.Wallet_Balance FROM Rider_Profile rp WHERE rp.User_Id=?`,
    [req.user.userId],
    (err, rp) => {
      if (err || !rp[0]) return res.status(500).json({ error: 'Error fetching rider' });

      // Always verify wallet balance is sufficient before booking
      if (parseFloat(rp[0].Wallet_Balance) < parseFloat(fare)) {
        return res.status(400).json({
          error: `Insufficient wallet balance. You have Rs. ${rp[0].Wallet_Balance} but the fare is Rs. ${fare}.`
        });
      }

      connection.query(
        `INSERT INTO Ride (Pickup_Address, Dropoff_Address, Pick_up_x, Pick_up_y, Drop_off_x, Drop_off_y, Scheduled_Time, Fare, Payment_Method, Rider_Id)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [pickup_address, dropoff_address, pickup_x || 0, pickup_y || 0, dropoff_x || 0, dropoff_y || 0,
         scheduled_time || null, fare, payment_method, rp[0].Rider_Id],
        (err, result) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ rideId: result.insertId, status: 'Requested' });
        }
      );
    }
  );
});

// Rider: validate a promo code without applying it (for live feedback in UI)
app.post('/api/rider/validate-promo', authMiddleware, requireRole('Rider'), (req, res) => {
  const { code, fare } = req.body;
  if (!code) return res.status(400).json({ error: 'Code required' });

  connection.query(
    `SELECT PromoCode_Id, Discount, Expiry_Date, Is_Active, Usage_Count, Max_Uses
     FROM PromoCode WHERE Code=? LIMIT 1`,
    [code],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      const pc = rows[0];
      if (!pc) return res.json({ valid: false, message: 'Invalid promo code.' });
      if (!pc.Is_Active || new Date(pc.Expiry_Date) < new Date())
        return res.json({ valid: false, message: 'Promo code has expired.' });
      if (pc.Usage_Count >= pc.Max_Uses)
        return res.json({ valid: false, message: 'Promo code usage limit reached.' });

      const discount = Math.round((fare || 0) * (pc.Discount / 100));
      res.json({
        valid: true,
        discount,
        discountPct: pc.Discount,
        message: `${pc.Discount}% off — Rs. ${discount} saved!`
      });
    }
  );
});

app.get('/api/rider/rides', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(`SELECT Rider_Id FROM Rider_Profile WHERE User_Id=?`, [req.user.userId], (err, rp) => {
    if (err || !rp[0]) return res.status(500).json({ error: 'Error fetching rider' });
    connection.query(
      `SELECT r.Ride_Id, r.Pickup_Address, r.Dropoff_Address, r.Fare, r.Ride_Status,
              r.Start_Time, r.End_Time, r.Distance_KM,
              u.Full_Name AS Driver_Name, v.Make, v.Model, v.License_Plate
       FROM Ride r
       LEFT JOIN Driver d ON r.Driver_Id = d.Driver_Id
       LEFT JOIN User u ON d.User_Id = u.User_Id
       LEFT JOIN Vehicle v ON r.Vehicle_Id = v.Vehicle_Id
       WHERE r.Rider_Id=? ORDER BY r.Ride_Id DESC`,
      [rp[0].Rider_Id],
      (err, rides) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rides);
      }
    );
  });
});

app.get('/api/rider/active-ride', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(`SELECT Rider_Id FROM Rider_Profile WHERE User_Id=?`, [req.user.userId], (err, rp) => {
    if (err || !rp[0]) return res.status(500).json({ error: 'Error fetching rider' });
    connection.query(
      `SELECT r.*, u.Full_Name AS Driver_Name, u.Phone AS Driver_Phone,
              v.Make, v.Model, v.License_Plate, v.Color
       FROM Ride r
       LEFT JOIN Driver d ON r.Driver_Id = d.Driver_Id
       LEFT JOIN User u ON d.User_Id = u.User_Id
       LEFT JOIN Vehicle v ON r.Vehicle_Id = v.Vehicle_Id
       WHERE r.Rider_Id=? AND r.Ride_Status NOT IN ('Completed','Cancelled')
       ORDER BY r.Ride_Id DESC LIMIT 1`,
      [rp[0].Rider_Id],
      (err, rides) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rides && rides.length ? rides[0] : null);
      }
    );
  });
});

app.post('/api/rider/rate', authMiddleware, requireRole('Rider'), (req, res) => {
  const { ride_id, score, comment } = req.body;
  connection.query(
    `SELECT ri.Driver_Id, d.User_Id AS Driver_User_Id FROM Ride ri JOIN Driver d ON ri.Driver_Id=d.Driver_Id WHERE ri.Ride_Id=?`,
    [ride_id],
    (err, rides) => {
      if (err || !rides[0]) return res.status(404).json({ error: 'Ride not found' });
      connection.query(
        `INSERT INTO RATING (Rated_By_Role, Rated_User_Id, Score, Comment, Ride_Id) VALUES ('Rider', ?, ?, ?, ?)`,
        [rides[0].Driver_User_Id, score, comment || null, ride_id],
        (err) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ success: true });
        }
      );
    }
  );
});

app.post('/api/rider/rate-driver', authMiddleware, requireRole('Rider'), (req, res) => {
  const { ride_id, score, comment } = req.body;
  connection.query(`SELECT Driver_Id FROM Ride WHERE Ride_Id=?`, [ride_id], (err, r) => {
    if (!r || !r[0] || !r[0].Driver_Id) return res.status(404).json({ error: 'Driver not found' });
    connection.query(`SELECT User_Id FROM Driver WHERE Driver_Id=?`, [r[0].Driver_Id], (err, d) => {
      if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
      connection.query(
        `INSERT INTO RATING (Rated_By_Role, Rated_User_Id, Score, Comment, Ride_Id) VALUES ('Rider', ?, ?, ?, ?)`,
        [d[0].User_Id, score, comment || null, ride_id],
        (err) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ success: true });
        }
      );
    });
  });
});

app.get('/api/rider/wallet', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(`SELECT Wallet_Balance FROM Rider_Profile WHERE User_Id=?`, [req.user.userId], (err, rp) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rp[0]);
  });
});

app.post('/api/rider/wallet/topup', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(
    `UPDATE Rider_Profile SET Wallet_Balance=Wallet_Balance+? WHERE User_Id=?`,
    [req.body.amount, req.user.userId],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});


app.get('/api/driver/profile', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(
    `SELECT u.Full_Name, u.Email, u.Phone, d.Driver_Id, d.Availability_Status,
            d.Verification_Status, d.Total_Trips, d.Wallet_Balance, d.Avg_Rating, d.City
     FROM Driver d JOIN User u ON d.User_Id=u.User_Id WHERE d.User_Id=?`,
    [req.user.userId],
    (err, data) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(data[0]);
    }
  );
});

app.put('/api/driver/availability', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(
    `UPDATE Driver SET Availability_Status=? WHERE User_Id=?`,
    [req.body.status, req.user.userId],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, status: req.body.status });
    }
  );
});

app.get('/api/driver/pending-rides', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(
    `SELECT r.Ride_Id, r.Pickup_Address, r.Dropoff_Address, r.Fare, r.Scheduled_Time,
            u.Full_Name AS Rider_Name, u.Phone AS Rider_Phone, rp.Avg_Rating AS Rider_Rating
     FROM Ride r
     JOIN Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
     JOIN User u ON rp.User_Id = u.User_Id
     WHERE r.Ride_Status='Requested' AND r.Driver_Id IS NULL
     ORDER BY r.Ride_Id DESC`,
    (err, rides) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rides);
    }
  );
});

// ─── LIVE POLLING ENDPOINTS ─────────────────────────────────────────────────

// Rider: poll active ride status (used by dashboards instead of re-login)
app.get('/api/rider/poll', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(`SELECT Rider_Id FROM Rider_Profile WHERE User_Id=?`, [req.user.userId], (err, rp) => {
    if (err || !rp[0]) return res.status(500).json({ error: 'Rider not found' });
    connection.query(
      `SELECT r.Ride_Id, r.Ride_Status, r.Fare,
              u.Full_Name AS Driver_Name, u.Phone AS Driver_Phone,
              v.Make, v.Model, v.License_Plate, v.Color
       FROM Ride r
       LEFT JOIN Driver d ON r.Driver_Id = d.Driver_Id
       LEFT JOIN User u ON d.User_Id = u.User_Id
       LEFT JOIN Vehicle v ON r.Vehicle_Id = v.Vehicle_Id
       WHERE r.Rider_Id=? AND r.Ride_Status NOT IN ('Completed','Cancelled')
       ORDER BY r.Ride_Id DESC LIMIT 1`,
      [rp[0].Rider_Id],
      (err, rides) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rides && rides.length ? rides[0] : null);
      }
    );
  });
});

// Driver: poll for new pending rides + their current active ride
app.get('/api/driver/poll', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(`SELECT Driver_Id, Verification_Status FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    const driverId = d[0].Driver_Id;
    const verified = d[0].Verification_Status;

    connection.query(
      `SELECT r.Ride_Id, r.Ride_Status, r.Pickup_Address, r.Dropoff_Address, r.Fare,
              u.Full_Name AS Rider_Name
       FROM Ride r
       JOIN Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
       JOIN User u ON rp.User_Id = u.User_Id
       WHERE r.Driver_Id=? AND r.Ride_Status NOT IN ('Completed','Cancelled')
       ORDER BY r.Ride_Id DESC LIMIT 1`,
      [driverId],
      (err, active) => {
        if (err) return res.status(500).json({ error: err.message });
        connection.query(
          `SELECT COUNT(*) AS cnt FROM Ride WHERE Ride_Status='Requested' AND Driver_Id IS NULL`,
          (err2, cnt) => {
            res.json({
              activeRide: active && active.length ? active[0] : null,
              pendingCount: (!err2 && cnt[0]) ? cnt[0].cnt : 0,
              verificationStatus: verified
            });
          }
        );
      }
    );
  });
});

// ─── DRIVER ACCEPT RIDE ──────────────────────────────────────────────────────

app.post('/api/driver/accept-ride', authMiddleware, requireRole('Driver'), (req, res) => {
  console.log('Accept ride request:', req.body);
  connection.query(`SELECT Driver_Id, Verification_Status FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    const driverId = d[0].Driver_Id;

    // Block unverified drivers from accepting rides
    if (d[0].Verification_Status !== 'Verified') {
      return res.status(403).json({ error: 'Your account is not yet verified by admin. You cannot accept rides until verified.' });
    }

    connection.query(
      `SELECT Vehicle_Id FROM Vehicle WHERE Driver_Id=? AND Verification_Status='Verified' LIMIT 1`,
      [driverId],
      (err, v) => {
        if (err || !v[0]) return res.status(400).json({ error: 'No verified vehicle found. Admin must verify your vehicle first.' });

        connection.query(
          `UPDATE Ride SET Ride_Status='Accepted', Driver_Id=?, Vehicle_Id=?
           WHERE Ride_Id=? AND Ride_Status='Requested'`,
          [driverId, v[0].Vehicle_Id, req.body.ride_id],
          (err, result) => {
            if (err) return res.status(500).json({ error: err.message });
            if (result.affectedRows === 0)
              return res.status(409).json({ error: 'Ride is no longer available or already accepted.' });

            connection.query(
              `UPDATE Driver SET Availability_Status='On Trip' WHERE Driver_Id=?`,
              [driverId],
              (err) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ success: true });
              }
            );
          }
        );
      }
    );
  });
});

app.post('/api/driver/update-ride-status', authMiddleware, requireRole('Driver'), (req, res) => {
  const { ride_id, status } = req.body;
  const allowed = ['Driver En Route', 'In Progress', 'Completed', 'Cancelled'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });

  let sql = `UPDATE Ride SET Ride_Status=?`;
  let params = [status];
  if (status === 'In Progress') sql += `, Start_Time=NOW()`;
  if (status === 'Completed') sql += `, End_Time=NOW()`;
  sql += ` WHERE Ride_Id=?`;
  params.push(ride_id);

  connection.query(sql, params, (err) => {
    if (err) return res.status(500).json({ error: err.message });

    if (status === 'Completed' || status === 'Cancelled') {
      connection.query(`SELECT Driver_Id FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
        if (err || !d[0]) return res.json({ success: true });
        const driverId = d[0].Driver_Id;

        if (status === 'Completed') {
          connection.query(`SELECT Fare, Rider_Id FROM Ride WHERE Ride_Id=?`, [ride_id], (err, r) => {
            if (err || !r[0]) return res.json({ success: true });

            const finalFare = parseFloat(r[0].Fare || 0);
            const riderId   = r[0].Rider_Id;

            function handleError(message) {
              connection.query(`UPDATE Ride SET Ride_Status='In Progress' WHERE Ride_Id=?`, [ride_id], () => {
                res.status(400).json({ error: message });
              });
            }

            function recordPayment(amount, callback) {
              connection.query(`SELECT Payment_Id FROM Payment WHERE Ride_Id=?`, [ride_id], (err, existing) => {
                if (err) return callback(err);
                if (existing && existing.length > 0) {
                  connection.query(
                    `UPDATE Payment SET Status='Paid', Method='Wallet', Amount=COALESCE(NULLIF(Amount,0),?) WHERE Ride_Id=?`,
                    [amount, ride_id], callback
                  );
                } else {
                  connection.query(
                    `INSERT INTO Payment (Amount, Ride_Id, Method, Status) VALUES (?,?,'Wallet','Paid')`,
                    [amount, ride_id], callback
                  );
                }
              });
            }

            function finalizeDriver() {
              // Credit driver wallet: 80% net after 20% commission
              const net = Math.round(finalFare * 0.8 * 100) / 100;
              connection.query(
                `UPDATE Driver SET Wallet_Balance=Wallet_Balance+?, Total_Trips=Total_Trips+1, Availability_Status='Online' WHERE Driver_Id=?`,
                [net, driverId],
                () => res.json({ success: true })
              );
            }

            function doWalletPayment(amount) {
              if (!amount || amount <= 0) return finalizeDriver();
              connection.query(`SELECT Wallet_Balance FROM Rider_Profile WHERE Rider_Id=?`, [riderId], (err, rider) => {
                if (err || !rider[0]) return res.status(500).json({ error: 'Error fetching rider profile' });
                if (parseFloat(rider[0].Wallet_Balance) < parseFloat(amount)) {
                  return handleError('Insufficient rider wallet balance to complete this ride');
                }
                connection.query(
                  `UPDATE Rider_Profile SET Wallet_Balance=Wallet_Balance-? WHERE Rider_Id=?`,
                  [amount, riderId],
                  (err) => {
                    if (err) return res.status(500).json({ error: err.message });
                    recordPayment(amount, (err) => {
                      if (err) return res.status(500).json({ error: err.message });
                      finalizeDriver();
                    });
                  }
                );
              });
            }

            if (!finalFare) {
              // No fare set — calculate using stored procedure then deduct
              connection.query(`CALL CalculateFare(?, ?, ?, ?, @fare)`, [ride_id, 10, 15, 'Economy'], (err) => {
                if (err) return res.status(500).json({ error: err.message });
                connection.query(`SELECT @fare AS fare`, (err, fareRows) => {
                  const fee = (fareRows && fareRows[0] && fareRows[0].fare) ? parseFloat(fareRows[0].fare) : 0;
                  doWalletPayment(fee);
                });
              });
            } else {
              doWalletPayment(finalFare);
            }
          });
        } else {
          connection.query(`UPDATE Driver SET Availability_Status='Online' WHERE Driver_Id=?`, [driverId], () => {
            res.json({ success: true });
          });
        }
      });
    } else {
      res.json({ success: true });
    }
  });
});

app.post('/api/driver/rate-rider', authMiddleware, requireRole('Driver'), (req, res) => {
  const { ride_id, score, comment } = req.body;
  connection.query(
    `SELECT ri.Rider_Id, rp.User_Id AS Rider_User_Id
     FROM Ride ri JOIN Rider_Profile rp ON ri.Rider_Id=rp.Rider_Id
     WHERE ri.Ride_Id=?`,
    [ride_id],
    (err, rides) => {
      if (err || !rides[0]) return res.status(404).json({ error: 'Ride not found' });
      connection.query(
        `INSERT INTO RATING (Rated_By_Role, Rated_User_Id, Score, Comment, Ride_Id) VALUES ('Driver',?,?,?,?)`,
        [rides[0].Rider_User_Id, score, comment || null, ride_id],
        (err) => {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ success: true });
        }
      );
    }
  );
});

app.get('/api/driver/rides', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(`SELECT Driver_Id FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    connection.query(
      `SELECT r.Ride_Id, r.Pickup_Address, r.Dropoff_Address, r.Fare, r.Ride_Status,
              r.Start_Time, r.End_Time, r.Distance_KM, u.Full_Name AS Rider_Name
       FROM Ride r
       JOIN Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
       JOIN User u ON rp.User_Id = u.User_Id
       WHERE r.Driver_Id=? ORDER BY r.Ride_Id DESC`,
      [d[0].Driver_Id],
      (err, rides) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rides);
      }
    );
  });
});

app.get('/api/driver/earnings-stats', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(`SELECT Driver_Id, Wallet_Balance FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    const driverId = d[0].Driver_Id;
    const stats = { walletBalance: d[0].Wallet_Balance || 0, todayEarnings: 0 };

    connection.query(
      `SELECT SUM(Amount * (1 - COALESCE(Commission_Perc, 0.2))) AS today
       FROM Payment p
       JOIN Ride r ON p.Ride_Id = r.Ride_Id
       WHERE r.Driver_Id = ? AND p.Status = 'Paid' AND DATE(p.Transaction_Date) = CURDATE()`,
      [driverId],
      (err, r) => {
        if (!err && r[0]) stats.todayEarnings = r[0].today || 0;
        res.json(stats);
      }
    );
  });
});

app.get('/api/driver/vehicles', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(`SELECT Driver_Id FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    connection.query(`SELECT * FROM Vehicle WHERE Driver_Id=?`, [d[0].Driver_Id], (err, vehicles) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(vehicles);
    });
  });
});

app.post('/api/driver/request-payout', authMiddleware, requireRole('Driver'), (req, res) => {
  connection.query(`SELECT Driver_Id FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    connection.query(`CALL RequestPayout(?,?)`, [d[0].Driver_Id, req.body.amount], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    });
  });
});


app.get('/api/user/reviews', authMiddleware, (req, res) => {
  const sql = `
    SELECT r.Score, r.Comment, r.Time_Stamp,
           u_by.Full_Name AS Rated_By
    FROM RATING r
    JOIN Ride ri ON r.Ride_Id = ri.Ride_Id
    JOIN User u_by ON (
      CASE
        WHEN r.Rated_By_Role='Driver' THEN
          (SELECT ud.User_Id FROM Driver d JOIN User ud ON d.User_Id=ud.User_Id WHERE d.Driver_Id=ri.Driver_Id)
        ELSE
          (SELECT ur.User_Id FROM Rider_Profile rp JOIN User ur ON rp.User_Id=ur.User_Id WHERE rp.Rider_Id=ri.Rider_Id)
      END
    ) = u_by.User_Id
    WHERE r.Rated_User_Id=?
    ORDER BY r.Time_Stamp DESC`;

  connection.query(sql, [req.user.userId], (err, reviews) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(reviews);
  });
});


app.get('/api/admin/stats', authMiddleware, requireRole('Admin'), (req, res) => {
  const stats = {};
  connection.query(`SELECT COUNT(*) AS cnt FROM User`, (err, r) => {
    if (err) return res.status(500).json({ error: err.message });
    stats.totalUsers = r[0].cnt;
    connection.query(`SELECT COUNT(*) AS cnt FROM Driver`, (err, r) => {
      if (err) return res.status(500).json({ error: err.message });
      stats.totalDrivers = r[0].cnt;
      connection.query(`SELECT COUNT(*) AS cnt FROM Rider_Profile`, (err, r) => {
        if (err) return res.status(500).json({ error: err.message });
        stats.totalRiders = r[0].cnt;
        connection.query(`SELECT COUNT(*) AS cnt FROM Ride WHERE Ride_Status='Completed'`, (err, r) => {
          if (err) return res.status(500).json({ error: err.message });
          stats.completedRides = r[0].cnt;
          connection.query(`SELECT COALESCE(SUM(Amount),0) AS total FROM Payment WHERE Status='Paid'`, (err, r) => {
            if (err) return res.status(500).json({ error: err.message });
            stats.totalRevenue = r[0].total;
            connection.query(`SELECT COUNT(*) AS cnt FROM Ride WHERE Ride_Status='Requested'`, (err, r) => {
              if (err) return res.status(500).json({ error: err.message });
              stats.pendingRides = r[0].cnt;
              res.json(stats);
            });
          });
        });
      });
    });
  });
});

app.get('/api/admin/users', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT User_Id, Full_Name, Email, Phone, Role, Status, Registration_Date FROM User ORDER BY User_Id DESC`,
    (err, users) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(users);
    }
  );
});

app.put('/api/admin/users/:id/status', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`UPDATE User SET Status=? WHERE User_Id=?`, [req.body.status, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.get('/api/admin/drivers', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT d.Driver_Id, u.Full_Name, u.Email, u.Status AS Account_Status,
            d.Verification_Status, d.Availability_Status, d.Total_Trips,
            d.Avg_Rating, d.City, d.License_No
     FROM Driver d JOIN User u ON d.User_Id=u.User_Id ORDER BY d.Driver_Id DESC`,
    (err, drivers) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(drivers);
    }
  );
});

app.put('/api/admin/drivers/:id/verify', authMiddleware, requireRole('Admin'), (req, res) => {
  const { status } = req.body;
  connection.query(`UPDATE Driver SET Verification_Status=? WHERE Driver_Id=?`, [status, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    if (status === 'Verified') {
      connection.query(`UPDATE Vehicle SET Verification_Status='Verified' WHERE Driver_Id=?`, [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
      });
    } else {
      res.json({ success: true });
    }
  });
});

app.get('/api/admin/rides', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT r.Ride_Id, r.Pickup_Address, r.Dropoff_Address, r.Fare, r.Ride_Status,
            r.Start_Time, r.End_Time, r.Distance_KM, r.Surge_Multiplier,
            ur.Full_Name AS Rider_Name, ud.Full_Name AS Driver_Name,
            v.Make, v.Model, v.License_Plate
     FROM Ride r
     JOIN Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
     JOIN User ur ON rp.User_Id = ur.User_Id
     LEFT JOIN Driver d ON r.Driver_Id = d.Driver_Id
     LEFT JOIN User ud ON d.User_Id = ud.User_Id
     LEFT JOIN Vehicle v ON r.Vehicle_Id = v.Vehicle_Id
     ORDER BY r.Ride_Id DESC LIMIT 200`,
    (err, rides) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rides);
    }
  );
});

app.get('/api/admin/revenue', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT d.City, SUM(p.Amount) AS Total_Revenue, COUNT(*) AS Trips
     FROM Payment p JOIN Ride r ON p.Ride_Id=r.Ride_Id JOIN Driver d ON r.Driver_Id=d.Driver_Id
     WHERE p.Status='Paid' GROUP BY d.City ORDER BY Total_Revenue DESC`,
    (err, byCity) => {
      if (err) return res.status(500).json({ error: err.message });
      connection.query(
        `SELECT Method, COUNT(*) AS Transactions, SUM(Amount) AS Total FROM Payment WHERE Status='Paid' GROUP BY Method`,
        (err, byMethod) => {
          if (err) return res.status(500).json({ error: err.message });
          connection.query(
            `SELECT COUNT(*) AS cnt, COALESCE(SUM(Amount),0) AS total FROM Payment WHERE Status='Refunded'`,
            (err, refunds) => {
              if (err) return res.status(500).json({ error: err.message });
              res.json({ byCity, byMethod, refunds: refunds[0] });
            }
          );
        }
      );
    }
  );
});

app.get('/api/admin/active-rides', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`SELECT * FROM ActiveRidesView`, (err, rides) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rides);
  });
});

app.get('/api/admin/top-drivers', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`SELECT * FROM TopDriversView LIMIT 20`, (err, drivers) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(drivers);
  });
});

app.get('/api/admin/leaderboard', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`SELECT * FROM DriverLeaderboardView WHERE City_Rank <= 10`, (err, data) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(data);
  });
});

app.post('/api/admin/promo', authMiddleware, requireRole('Admin'), (req, res) => {
  const { code, discount, expiry_date, max_uses } = req.body;
  connection.query(
    `INSERT INTO PromoCode (Code, Discount, Expiry_Date, Max_Uses) VALUES (?,?,?,?)`,
    [code, discount, expiry_date, max_uses || 100],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ promoId: result.insertId });
    }
  );
});

app.get('/api/admin/promos', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`SELECT * FROM PromoCode ORDER BY PromoCode_Id DESC`, (err, promos) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(promos);
  });
});

// Admin: toggle promo active/inactive
app.put('/api/admin/promo/:id/toggle', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `UPDATE PromoCode SET Is_Active = NOT Is_Active WHERE PromoCode_Id = ?`,
    [req.params.id],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      if (result.affectedRows === 0) return res.status(404).json({ error: 'Promo code not found' });
      res.json({ success: true });
    }
  );
});

// Admin: delete promo code
app.delete('/api/admin/promo/:id', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `DELETE FROM PromoCode WHERE PromoCode_Id = ?`,
    [req.params.id],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      if (result.affectedRows === 0) return res.status(404).json({ error: 'Promo code not found' });
      res.json({ success: true });
    }
  );
});

app.get('/api/admin/payouts', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT py.*, u.Full_Name FROM Payout py
     JOIN Driver d ON py.Driver_Id=d.Driver_Id
     JOIN User u ON d.User_Id=u.User_Id
     ORDER BY py.Payout_Id DESC`,
    (err, payouts) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(payouts);
    }
  );
});

app.put('/api/admin/payouts/:id', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`UPDATE Payout SET Status=? WHERE Payout_Id=?`, [req.body.status, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});


app.post('/api/payment/mark-paid', authMiddleware, (req, res) => {
  const { ride_id, method } = req.body;
  connection.query(`SELECT Fare, Rider_Id, Driver_Id FROM Ride WHERE Ride_Id=?`, [ride_id], (err, ride) => {
    if (err || !ride[0]) return res.status(404).json({ error: 'Ride not found' });
    const amount = parseFloat(ride[0].Fare) || 0;
    const riderId = ride[0].Rider_Id;
    const driverId = ride[0].Driver_Id;

    // Check existing payment
    connection.query(`SELECT Payment_Id, Status, PromoCode_Id FROM Payment WHERE Ride_Id=?`, [ride_id], (err, payResults) => {
      if (err) return res.status(500).json({ error: err.message });
      const payment = payResults && payResults[0];
      const alreadyPaid = payment && payment.Status === 'Paid';

      function afterPaid() {
        // Credit driver wallet (80% net after 20% commission)
        if (driverId && !alreadyPaid) {
          const net = Math.round(amount * 0.8 * 100) / 100;
          connection.query(
            `UPDATE Driver SET Wallet_Balance=Wallet_Balance+?, Total_Trips=Total_Trips+1 WHERE Driver_Id=?`,
            [net, driverId],
            () => {
              if (payment && payment.PromoCode_Id) {
                connection.query(
                  `UPDATE PromoCode SET Usage_Count = Usage_Count + 1 WHERE PromoCode_Id = ?`,
                  [payment.PromoCode_Id],
                  () => res.json({ success: true, driverCredited: net })
                );
              } else {
                res.json({ success: true, driverCredited: net });
              }
            }
          );
        } else if (payment && payment.PromoCode_Id && !alreadyPaid) {
          connection.query(
            `UPDATE PromoCode SET Usage_Count = Usage_Count + 1 WHERE PromoCode_Id = ?`,
            [payment.PromoCode_Id],
            () => res.json({ success: true })
          );
        } else {
          res.json({ success: true });
        }
      }

      if (method === 'Wallet' && !alreadyPaid) {
        connection.query(`SELECT Wallet_Balance FROM Rider_Profile WHERE Rider_Id=?`, [riderId], (err, rider) => {
          if (err || !rider[0]) return res.status(500).json({ error: 'Error fetching rider profile' });
          if (rider[0].Wallet_Balance < amount) return res.status(400).json({ error: 'Insufficient wallet balance' });
          connection.query(
            `UPDATE Rider_Profile SET Wallet_Balance = Wallet_Balance - ? WHERE Rider_Id=?`,
            [amount, riderId],
            (err) => {
              if (err) return res.status(500).json({ error: err.message });
              processPayment();
            }
          );
        });
      } else {
        processPayment();
      }

      function processPayment() {
        if (payment) {
          if (alreadyPaid) return afterPaid();
          connection.query(
            `UPDATE Payment SET Status='Paid', Method=?, Amount=COALESCE(NULLIF(Amount,0),?) WHERE Ride_Id=?`,
            [method || 'Cash', amount, ride_id],
            (err) => {
              if (err) return res.status(500).json({ error: err.message });
              connection.query(`UPDATE Ride SET Ride_Status='Completed', End_Time=COALESCE(End_Time,NOW()) WHERE Ride_Id=? AND Ride_Status NOT IN ('Completed')`, [ride_id], () => {
                afterPaid();
              });
            }
          );
        } else {
          connection.query(
            `INSERT INTO Payment (Amount, Ride_Id, Method, Status) VALUES (?,?,?,'Paid')`,
            [amount, ride_id, method || 'Cash'],
            (err) => {
              if (err) return res.status(500).json({ error: err.message });
              connection.query(`UPDATE Ride SET Ride_Status='Completed', End_Time=COALESCE(End_Time,NOW()) WHERE Ride_Id=? AND Ride_Status NOT IN ('Completed')`, [ride_id], () => {
                afterPaid();
              });
            }
          );
        }
      }
    });
  });
});

// Driver: mark cash as received for their active ride
app.post('/api/driver/mark-cash-paid', authMiddleware, requireRole('Driver'), (req, res) => {
  const { ride_id } = req.body;
  connection.query(`SELECT Driver_Id FROM Driver WHERE User_Id=?`, [req.user.userId], (err, d) => {
    if (err || !d[0]) return res.status(500).json({ error: 'Driver not found' });
    connection.query(
      `SELECT Fare FROM Ride WHERE Ride_Id=? AND Driver_Id=?`,
      [ride_id, d[0].Driver_Id],
      (err, r) => {
        if (err || !r[0]) return res.status(404).json({ error: 'Ride not found or not assigned to you' });
        const amount = r[0].Fare || 0;
        connection.query(
          `SELECT Payment_Id FROM Payment WHERE Ride_Id=?`, [ride_id], (err, existing) => {
            const upsert = (cb) => {
              if (existing && existing.length > 0) {
                connection.query(`UPDATE Payment SET Status='Paid', Method='Cash', Amount=COALESCE(NULLIF(Amount,0),?) WHERE Ride_Id=?`, [amount, ride_id], cb);
              } else {
                connection.query(`INSERT INTO Payment (Amount, Ride_Id, Method, Status) VALUES (?,'` + ride_id + `','Cash','Paid')`, [amount], cb);
              }
            };
            upsert((err) => {
              if (err) return res.status(500).json({ error: err.message });
              // Ensure ride is marked Completed
              connection.query(`UPDATE Ride SET Ride_Status='Completed', End_Time=COALESCE(End_Time,NOW()) WHERE Ride_Id=?`, [ride_id], () => {
                // Credit driver wallet (net of commission)
                const net = Math.round(amount * 0.8 * 100) / 100;
                connection.query(`UPDATE Driver SET Wallet_Balance=Wallet_Balance+?, Total_Trips=Total_Trips+1 WHERE Driver_Id=?`, [net, d[0].Driver_Id], () => {
                  res.json({ success: true });
                });
              });
            });
          }
        );
      }
    );
  });
});


app.post('/api/fare/calculate', authMiddleware, (req, res) => {
  const { ride_id, distance_km, duration_min, vehicle_type } = req.body;
  connection.query(`CALL CalculateFare(?,?,?,?,@fare);`, [ride_id, distance_km, duration_min, vehicle_type || 'Economy'], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    connection.query(`SELECT Fare, Surge_Multiplier FROM Ride WHERE Ride_Id=?`, [ride_id], (err, rides) => {
      if (err || !rides[0]) return res.status(500).json({ error: 'Failed to retrieve fare' });
      res.json({ fare: rides[0].Fare, surgeMultiplier: rides[0].Surge_Multiplier });
    });
  });
});

app.post('/api/fare/estimate', authMiddleware, (req, res) => {
  const { distance_km, duration_min, vehicle_type } = req.body;

  let baseRate = 80, kmRate = 25, minRate = 3, surge = 1.0;

  if (vehicle_type === 'Premium') { baseRate = 150; kmRate = 45; }
  else if (vehicle_type === 'Bike') { baseRate = 40; kmRate = 12; }

  const hour = new Date().getHours();
  if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 20)) surge = 1.5;

  const baseFare = baseRate + (kmRate * (distance_km || 5)) + (minRate * (duration_min || 15));
  const finalFare = Math.round(baseFare * surge);

  res.json({ fare: finalFare, surgeMultiplier: surge });
});




// ─── MISSING ENDPOINTS FOR RUBRIC COMPLIANCE ───────────────────────────────

// Admin: full driver earnings report
app.get('/api/admin/driver-earnings', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT
        ud.Full_Name AS Driver_Name, ud.Email,
        d.City, d.Total_Trips, d.Avg_Rating,
        COALESCE(SUM(p.Amount),0) AS Gross_Revenue,
        COALESCE(SUM(p.Amount * p.Commission_Perc),0) AS Platform_Commission,
        COALESCE(SUM(p.Amount * (1 - p.Commission_Perc)),0) AS Driver_Net_Earnings,
        d.Wallet_Balance
     FROM Driver d
     JOIN User ud ON d.User_Id = ud.User_Id
     LEFT JOIN Ride ri ON ri.Driver_Id = d.Driver_Id
     LEFT JOIN Payment p ON p.Ride_Id = ri.Ride_Id AND p.Status='Paid'
     GROUP BY d.Driver_Id, ud.Full_Name, ud.Email, d.City, d.Total_Trips, d.Avg_Rating, d.Wallet_Balance
     ORDER BY Driver_Net_Earnings DESC`,
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// Admin: refund & dispute totals
app.get('/api/admin/refunds', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT COUNT(*) AS Total_Refunds, COALESCE(SUM(Amount),0) AS Total_Refunded
     FROM Payment WHERE Status='Refunded'`,
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows[0]);
    }
  );
});

// Admin: vehicle management
app.get('/api/admin/vehicles', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT v.*, u.Full_Name AS Driver_Name, d.City
     FROM Vehicle v
     JOIN Driver d ON v.Driver_Id = d.Driver_Id
     JOIN User u ON d.User_Id = u.User_Id
     ORDER BY v.Vehicle_Id DESC`,
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

app.put('/api/admin/vehicles/:id/verify', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `UPDATE Vehicle SET Verification_Status=? WHERE Vehicle_Id=?`,
    [req.body.status, req.params.id],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

// Admin: fare rules (stored as app-level config, can be persisted in DB via a config table)
app.get('/api/admin/fare-rules', authMiddleware, requireRole('Admin'), (req, res) => {
  // Return current hardcoded rules (matches stored procedure)
  res.json({
    economy: { base_rate: 80, per_km: 25, per_min: 3 },
    premium: { base_rate: 150, per_km: 45, per_min: 3 },
    bike:    { base_rate: 40,  per_km: 12, per_min: 3 },
    surge_multiplier: 1.5,
    surge_hours: '7–9 AM and 5–8 PM',
    commission_pct: 20
  });
});

// Admin: all ratings for review
app.get('/api/admin/ratings', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(
    `SELECT rt.Rating_Id, rt.Rated_By_Role, rt.Score, rt.Comment, rt.Time_Stamp,
            u_rated.Full_Name AS Rated_User,
            ri.Ride_Id
     FROM RATING rt
     JOIN User u_rated ON rt.Rated_User_Id = u_rated.User_Id
     JOIN Ride ri ON rt.Ride_Id = ri.Ride_Id
     ORDER BY rt.Time_Stamp DESC LIMIT 100`,
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// Admin: suspend/ban user (update status)
app.put('/api/admin/users/:id/status', authMiddleware, requireRole('Admin'), (req, res) => {
  connection.query(`UPDATE User SET Status=? WHERE User_Id=?`, [req.body.status, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// Rider: schedule ride
app.post('/api/rider/schedule', authMiddleware, requireRole('Rider'), (req, res) => {
  const { pickup_x, pickup_y, dropoff_x, dropoff_y, pickup_address, dropoff_address, scheduled_time } = req.body;
  connection.query(`SELECT Rider_Id FROM Rider_Profile WHERE User_Id=?`, [req.user.userId], (err, riders) => {
    if (err || !riders[0]) return res.status(500).json({ error: 'Rider not found' });
    connection.query(
      `INSERT INTO Ride (Pick_up_x, Pick_up_y, Drop_off_x, Drop_off_y, Pickup_Address, Dropoff_Address, Scheduled_Time, Rider_Id)
       VALUES (?,?,?,?,?,?,?,?)`,
      [pickup_x||0, pickup_y||0, dropoff_x||0, dropoff_y||0, pickup_address, dropoff_address, scheduled_time, riders[0].Rider_Id],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ ride_id: result.insertId });
      }
    );
  });
});

// Rider: cancel ride
app.post('/api/rider/cancel-ride', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(
    `UPDATE Ride SET Ride_Status='Cancelled' WHERE Ride_Id=? AND Ride_Status IN ('Requested','Accepted')`,
    [req.body.ride_id],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, affected: result.affectedRows });
    }
  );
});

// Rider: apply promo
app.post('/api/rider/apply-promo', authMiddleware, requireRole('Rider'), (req, res) => {
  connection.query(
    `CALL ApplyPromoCode(?,?,@disc,@msg); SELECT @disc AS discount, @msg AS message`,
    [req.body.payment_id, req.body.code],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message });
      const row = results[1][0];
      res.json(row);
    }
  );
});


app.listen(PORT, () => console.log(`RideFlow API running on http://localhost:${PORT}`));