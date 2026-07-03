
CREATE DATABASE IF NOT EXISTS RideFlow;
USE RideFlow;

DROP TABLE IF EXISTS RATING;
DROP TABLE IF EXISTS Payment;
DROP TABLE IF EXISTS PromoCode;
DROP TABLE IF EXISTS Ride;
DROP TABLE IF EXISTS Rider_Profile;
DROP TABLE IF EXISTS Vehicle;
DROP TABLE IF EXISTS Payout;
DROP TABLE IF EXISTS Driver;
DROP TABLE IF EXISTS User;


CREATE TABLE User (
    User_Id        INT AUTO_INCREMENT PRIMARY KEY,
    Full_Name      VARCHAR(100)  NOT NULL,
    Email          VARCHAR(100)  NOT NULL UNIQUE,
    Phone          VARCHAR(15)   NOT NULL,
    Password_Hash  VARCHAR(255)  NOT NULL,
    Role           ENUM('Admin','Rider','Driver') NOT NULL DEFAULT 'Rider',
    Status         ENUM('Active','Suspended','Banned') NOT NULL DEFAULT 'Active',
    Registration_Date DATE NOT NULL DEFAULT (CURRENT_DATE)
);

CREATE TABLE Driver (
    Driver_Id           INT AUTO_INCREMENT PRIMARY KEY,
    License_No          VARCHAR(30)   NOT NULL UNIQUE,
    CNIC                VARCHAR(15)   NOT NULL UNIQUE,
    Profile_Photo       VARCHAR(255)  DEFAULT NULL,          
    Verification_Status ENUM('Pending','Verified','Rejected') NOT NULL DEFAULT 'Pending',
    Availability_Status ENUM('Online','Offline','On Trip')    NOT NULL DEFAULT 'Offline',
    Total_Trips         INT           NOT NULL DEFAULT 0,
    Wallet_Balance      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    Avg_Rating          DECIMAL(3,2)  NOT NULL DEFAULT 0.00,
    City                VARCHAR(60)   NOT NULL DEFAULT 'Islamabad',
    User_Id             INT           NOT NULL UNIQUE,
    FOREIGN KEY (User_Id) REFERENCES User(User_Id) ON DELETE CASCADE
);

CREATE TABLE Payout (
    Payout_Id   INT AUTO_INCREMENT PRIMARY KEY,
    Amount      DECIMAL(10,2) NOT NULL CHECK (Amount > 0),
    Payout_Date DATE          NOT NULL DEFAULT (CURRENT_DATE),
    Status      ENUM('Pending','Completed','Rejected') NOT NULL DEFAULT 'Pending',
    Driver_Id   INT           NOT NULL,
    FOREIGN KEY (Driver_Id) REFERENCES Driver(Driver_Id) ON DELETE CASCADE
);

CREATE TABLE Vehicle (
    Vehicle_Id          INT AUTO_INCREMENT PRIMARY KEY,
    Color               VARCHAR(20)  NOT NULL,
    Year                YEAR         NOT NULL,
    Model               VARCHAR(60)  NOT NULL,
    Make                VARCHAR(60)  NOT NULL,
    License_Plate       VARCHAR(20)  NOT NULL UNIQUE,
    Verification_Status ENUM('Pending','Verified','Rejected') NOT NULL DEFAULT 'Pending',
    Vehicle_Type        ENUM('Economy','Premium','Bike') NOT NULL DEFAULT 'Economy',
    Driver_Id           INT          NOT NULL,
    FOREIGN KEY (Driver_Id) REFERENCES Driver(Driver_Id) ON DELETE CASCADE
);

CREATE TABLE Rider_Profile (
    Rider_Id    INT AUTO_INCREMENT PRIMARY KEY,
    Avg_Rating  DECIMAL(3,2) NOT NULL DEFAULT 0.00,
    Rides_Taken INT          NOT NULL DEFAULT 0,
    City        VARCHAR(60)  NOT NULL DEFAULT 'Islamabad',
    Wallet_Balance DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    User_Id     INT          NOT NULL UNIQUE,
    FOREIGN KEY (User_Id) REFERENCES User(User_Id) ON DELETE CASCADE
);

CREATE TABLE Ride (
    Ride_Id         INT AUTO_INCREMENT PRIMARY KEY,
    Fare            DECIMAL(10,2)  DEFAULT NULL,
    Start_Time      DATETIME       DEFAULT NULL,
    End_Time        DATETIME       DEFAULT NULL,
    Scheduled_Time  DATETIME       DEFAULT NULL,
    Surge_Multiplier DECIMAL(5,3)  NOT NULL DEFAULT 1.000,
    Ride_Status     ENUM('Requested','Accepted','Driver En Route','In Progress','Completed','Cancelled')
                    NOT NULL DEFAULT 'Requested',
    Drop_off_x      DECIMAL(10,7)  NOT NULL,
    Drop_off_y      DECIMAL(10,7)  NOT NULL,
    Pick_up_x       DECIMAL(10,7)  NOT NULL,
    Pick_up_y       DECIMAL(10,7)  NOT NULL,
    Pickup_Address  VARCHAR(200)   NOT NULL DEFAULT '',
    Dropoff_Address VARCHAR(200)   NOT NULL DEFAULT '',
    Distance_KM     DECIMAL(8,2)   DEFAULT NULL,
    Vehicle_Id      INT            DEFAULT NULL,
    Driver_Id       INT            DEFAULT NULL,
    Rider_Id        INT            NOT NULL,
    FOREIGN KEY (Vehicle_Id) REFERENCES Vehicle(Vehicle_Id),
    FOREIGN KEY (Driver_Id)  REFERENCES Driver(Driver_Id),
    FOREIGN KEY (Rider_Id)   REFERENCES Rider_Profile(Rider_Id)
);

CREATE TABLE PromoCode (
    PromoCode_Id INT AUTO_INCREMENT PRIMARY KEY,
    Code         VARCHAR(20)   NOT NULL UNIQUE,
    Discount     DECIMAL(5,2)  NOT NULL CHECK (Discount > 0),
    Expiry_Date  DATE          NOT NULL,
    Usage_Count  INT           NOT NULL DEFAULT 0,
    Max_Uses     INT           NOT NULL DEFAULT 100,
    Is_Active    BOOLEAN       NOT NULL DEFAULT TRUE
);

CREATE TABLE Payment (
    Payment_Id       INT AUTO_INCREMENT PRIMARY KEY,
    Transaction_Date DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Method           ENUM('Cash','Wallet','Card') NOT NULL DEFAULT 'Cash',
    Status           ENUM('Pending','Paid','Failed','Refunded') NOT NULL DEFAULT 'Pending',
    Amount           DECIMAL(10,2) NOT NULL CHECK (Amount >= 0),
    Commission_Perc  DECIMAL(5,3)  NOT NULL DEFAULT 0.200,
    PromoCode_Disc   DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    Ride_Id          INT           NOT NULL UNIQUE,
    PromoCode_Id     INT           DEFAULT NULL,
    FOREIGN KEY (Ride_Id)      REFERENCES Ride(Ride_Id),
    FOREIGN KEY (PromoCode_Id) REFERENCES PromoCode(PromoCode_Id)
);

CREATE TABLE RATING (
    Rating_Id    INT AUTO_INCREMENT PRIMARY KEY,
    Rated_By_Role ENUM('Rider','Driver') NOT NULL,
    Rated_User_Id INT           NOT NULL,
    Score        INT            NOT NULL CHECK (Score BETWEEN 1 AND 5),
    Comment      VARCHAR(300)   DEFAULT NULL,
    Time_Stamp   TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Ride_Id      INT            NOT NULL,
    FOREIGN KEY (Rated_User_Id) REFERENCES User(User_Id),
    FOREIGN KEY (Ride_Id)       REFERENCES Ride(Ride_Id)
);




CREATE INDEX idx_ride_rider_id     ON Ride(Rider_Id);
CREATE INDEX idx_ride_driver_id    ON Ride(Driver_Id);
CREATE INDEX idx_ride_status       ON Ride(Ride_Status);
CREATE INDEX idx_driver_city       ON Driver(City);
CREATE INDEX idx_rider_city        ON Rider_Profile(City);
CREATE INDEX idx_payment_ride      ON Payment(Ride_Id);
CREATE INDEX idx_rating_ride       ON RATING(Ride_Id);






CREATE OR REPLACE VIEW ActiveRidesView AS
SELECT
    r.Ride_Id,
    r.Ride_Status,
    r.Pickup_Address,
    r.Dropoff_Address,
    r.Start_Time,
    r.Surge_Multiplier,
    u_rider.Full_Name  AS Rider_Name,
    u_rider.Phone      AS Rider_Phone,
    u_driver.Full_Name AS Driver_Name,
    u_driver.Phone     AS Driver_Phone,
    v.Make,
    v.Model,
    v.License_Plate,
    v.Vehicle_Type
FROM Ride r
JOIN Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
JOIN User u_rider      ON rp.User_Id  = u_rider.User_Id
LEFT JOIN Driver d     ON r.Driver_Id = d.Driver_Id
LEFT JOIN User u_driver ON d.User_Id  = u_driver.User_Id
LEFT JOIN Vehicle v    ON r.Vehicle_Id = v.Vehicle_Id
WHERE r.Ride_Status NOT IN ('Completed','Cancelled');


CREATE OR REPLACE VIEW TopDriversView AS
SELECT
    d.Driver_Id,
    u.Full_Name,
    u.Phone,
    d.City,
    d.Avg_Rating,
    d.Total_Trips,
    d.Availability_Status
FROM Driver d
JOIN User u ON d.User_Id = u.User_Id
WHERE d.Avg_Rating > 4.5
  AND d.Verification_Status = 'Verified'
ORDER BY d.Avg_Rating DESC;


CREATE OR REPLACE VIEW DriverLeaderboardView AS
SELECT
    d.Driver_Id,
    u.Full_Name,
    d.City,
    d.Avg_Rating,
    d.Total_Trips,
    RANK() OVER (PARTITION BY d.City ORDER BY d.Avg_Rating DESC) AS City_Rank
FROM Driver d
JOIN User u ON d.User_Id = u.User_Id
WHERE d.Verification_Status = 'Verified';





DELIMITER $$


CREATE PROCEDURE CalculateFare(
    IN  p_ride_id         INT,
    IN  p_distance_km     DECIMAL(8,2),
    IN  p_duration_min    INT,
    IN  p_vehicle_type    VARCHAR(20),
    OUT p_final_fare      DECIMAL(10,2)
)
BEGIN
    DECLARE v_base_rate    DECIMAL(6,2) DEFAULT 80.00;
    DECLARE v_per_km_rate  DECIMAL(6,2) DEFAULT 25.00;
    DECLARE v_per_min_rate DECIMAL(6,2) DEFAULT 3.00;
    DECLARE v_surge        DECIMAL(5,3) DEFAULT 1.000;
    DECLARE v_hour         INT;
    DECLARE v_base_fare    DECIMAL(10,2);

    
    IF p_vehicle_type = 'Premium' THEN
        SET v_base_rate   = 150.00;
        SET v_per_km_rate = 45.00;
    ELSEIF p_vehicle_type = 'Bike' THEN
        SET v_base_rate   = 40.00;
        SET v_per_km_rate = 12.00;
    END IF;

    
    SET v_hour = HOUR(NOW());
    IF (v_hour BETWEEN 7 AND 9) OR (v_hour BETWEEN 17 AND 20) THEN
        SET v_surge = 1.500;
    END IF;

    SET v_base_fare   = v_base_rate + (v_per_km_rate * p_distance_km) + (v_per_min_rate * p_duration_min);
    SET p_final_fare  = ROUND(v_base_fare * v_surge, 2);

    
    UPDATE Ride SET
        Fare             = p_final_fare,
        Surge_Multiplier = v_surge,
        Distance_KM      = p_distance_km
    WHERE Ride_Id = p_ride_id;
END$$


CREATE PROCEDURE ApplyPromoCode(
    IN  p_payment_id  INT,
    IN  p_code        VARCHAR(20),
    OUT p_discount    DECIMAL(10,2),
    OUT p_message     VARCHAR(100)
)
BEGIN
    DECLARE v_promo_id  INT;
    DECLARE v_disc_pct  DECIMAL(5,2);
    DECLARE v_expiry    DATE;
    DECLARE v_active    BOOLEAN;
    DECLARE v_usage     INT;
    DECLARE v_max       INT;
    DECLARE v_amount    DECIMAL(10,2);

    SELECT PromoCode_Id, Discount, Expiry_Date, Is_Active, Usage_Count, Max_Uses
    INTO   v_promo_id, v_disc_pct, v_expiry, v_active, v_usage, v_max
    FROM   PromoCode WHERE Code = p_code LIMIT 1;

    IF v_promo_id IS NULL THEN
        SET p_discount = 0; SET p_message = 'Invalid promo code.';
    ELSEIF NOT v_active OR v_expiry < CURRENT_DATE THEN
        SET p_discount = 0; SET p_message = 'Promo code expired or inactive.';
    ELSEIF v_usage >= v_max THEN
        SET p_discount = 0; SET p_message = 'Promo code usage limit reached.';
    ELSE
        SELECT Amount INTO v_amount FROM Payment WHERE Payment_Id = p_payment_id;
        SET p_discount = ROUND(v_amount * (v_disc_pct / 100), 2);
        UPDATE Payment SET
            PromoCode_Id   = v_promo_id,
            PromoCode_Disc = p_discount,
            Amount         = Amount - p_discount
        WHERE Payment_Id = p_payment_id;
        SET p_message = CONCAT('Discount of Rs. ', p_discount, ' applied!');
    END IF;
END$$


CREATE PROCEDURE RequestPayout(
    IN p_driver_id INT,
    IN p_amount    DECIMAL(10,2)
)
BEGIN
    DECLARE v_balance DECIMAL(10,2);
    SELECT Wallet_Balance INTO v_balance FROM Driver WHERE Driver_Id = p_driver_id;
    IF v_balance < p_amount THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient wallet balance.';
    ELSE
        INSERT INTO Payout(Amount, Driver_Id) VALUES (p_amount, p_driver_id);
        UPDATE Driver SET Wallet_Balance = Wallet_Balance - p_amount WHERE Driver_Id = p_driver_id;
    END IF;
END$$

DELIMITER ;





DELIMITER $$


CREATE TRIGGER trg_payment_paid_complete_ride_insert
AFTER INSERT ON Payment
FOR EACH ROW
BEGIN
    DECLARE v_driver_id   INT;
    DECLARE v_net_earning DECIMAL(10,2);

    IF NEW.Status = 'Paid' THEN
        UPDATE Ride SET Ride_Status = 'Completed' WHERE Ride_Id = NEW.Ride_Id;
        SELECT Driver_Id INTO v_driver_id FROM Ride WHERE Ride_Id = NEW.Ride_Id;
        SET v_net_earning = ROUND(NEW.Amount * (1 - NEW.Commission_Perc), 2);
        IF v_driver_id IS NOT NULL THEN
            UPDATE Driver SET Wallet_Balance = Wallet_Balance + v_net_earning, Total_Trips = Total_Trips + 1 WHERE Driver_Id = v_driver_id;
        END IF;
    END IF;
END$$

CREATE TRIGGER trg_payment_paid_complete_ride_update
AFTER UPDATE ON Payment
FOR EACH ROW
BEGIN
    DECLARE v_driver_id   INT;
    DECLARE v_net_earning DECIMAL(10,2);

    IF NEW.Status = 'Paid' AND OLD.Status <> 'Paid' THEN
        UPDATE Ride SET Ride_Status = 'Completed' WHERE Ride_Id = NEW.Ride_Id;
        SELECT Driver_Id INTO v_driver_id FROM Ride WHERE Ride_Id = NEW.Ride_Id;
        SET v_net_earning = ROUND(NEW.Amount * (1 - NEW.Commission_Perc), 2);
        IF v_driver_id IS NOT NULL THEN
            UPDATE Driver SET Wallet_Balance = Wallet_Balance + v_net_earning, Total_Trips = Total_Trips + 1 WHERE Driver_Id = v_driver_id;
        END IF;
    END IF;
END$$


CREATE TRIGGER trg_flag_low_rated_driver
AFTER INSERT ON RATING
FOR EACH ROW
BEGIN
    DECLARE v_driver_id  INT;
    DECLARE v_avg        DECIMAL(3,2);
    DECLARE v_user_id    INT;
    DECLARE v_rider_id   INT DEFAULT NULL;

    
    SELECT Driver_Id INTO v_driver_id FROM Ride WHERE Ride_Id = NEW.Ride_Id;

    IF v_driver_id IS NOT NULL AND NEW.Rated_By_Role = 'Rider' THEN
        
        SELECT AVG(rt.Score) INTO v_avg
        FROM RATING rt
        JOIN Ride ri ON rt.Ride_Id = ri.Ride_Id
        WHERE ri.Driver_Id = v_driver_id AND rt.Rated_By_Role = 'Rider';

        UPDATE Driver SET Avg_Rating = COALESCE(v_avg, 0) WHERE Driver_Id = v_driver_id;

        IF v_avg < 3.5 THEN
            SELECT User_Id INTO v_user_id FROM Driver WHERE Driver_Id = v_driver_id;
            UPDATE User SET Status = 'Suspended' WHERE User_Id = v_user_id;
        END IF;
    END IF;

    
    IF NEW.Rated_By_Role = 'Driver' THEN
        SELECT Rider_Id INTO v_rider_id FROM Ride WHERE Ride_Id = NEW.Ride_Id;
        IF v_rider_id IS NOT NULL THEN
            SELECT AVG(rt.Score) INTO v_avg
            FROM RATING rt
            JOIN Ride ri ON rt.Ride_Id = ri.Ride_Id
            WHERE ri.Rider_Id = v_rider_id AND rt.Rated_By_Role = 'Driver';
            UPDATE Rider_Profile SET Avg_Rating = COALESCE(v_avg, 0) WHERE Rider_Id = v_rider_id;
        END IF;
    END IF;
END$$


CREATE TRIGGER trg_promo_usage_increment
AFTER UPDATE ON Payment
FOR EACH ROW
BEGIN
    IF NEW.PromoCode_Id IS NOT NULL AND OLD.PromoCode_Id IS NULL THEN
        UPDATE PromoCode SET Usage_Count = Usage_Count + 1 WHERE PromoCode_Id = NEW.PromoCode_Id;
    END IF;
END$$


CREATE TRIGGER trg_increment_rides_taken
AFTER UPDATE ON Ride
FOR EACH ROW
BEGIN
    IF NEW.Ride_Status = 'Completed' AND OLD.Ride_Status <> 'Completed' THEN
        UPDATE Rider_Profile SET Rides_Taken = Rides_Taken + 1 WHERE Rider_Id = NEW.Rider_Id;
    END IF;
END$$

DELIMITER ;





SET GLOBAL event_scheduler = ON;

DELIMITER $$


CREATE EVENT IF NOT EXISTS evt_expire_promo_codes
ON SCHEDULE EVERY 1 DAY
STARTS (CURRENT_DATE + INTERVAL 1 DAY)
DO
BEGIN
    UPDATE PromoCode SET Is_Active = FALSE
    WHERE Expiry_Date < CURRENT_DATE AND Is_Active = TRUE;
END$$

DELIMITER ;






CREATE USER IF NOT EXISTS 'rider_role'@'localhost'   IDENTIFIED BY 'rider_pass_2026';
CREATE USER IF NOT EXISTS 'driver_role'@'localhost'  IDENTIFIED BY 'driver_pass_2026';
CREATE USER IF NOT EXISTS 'admin_role'@'localhost'   IDENTIFIED BY 'admin_pass_2026';
CREATE USER IF NOT EXISTS 'support_role'@'localhost' IDENTIFIED BY 'support_pass_2026';


GRANT SELECT, INSERT ON RideFlow.Ride           TO 'rider_role'@'localhost';
GRANT SELECT, INSERT ON RideFlow.Payment        TO 'rider_role'@'localhost';
GRANT SELECT          ON RideFlow.PromoCode     TO 'rider_role'@'localhost';
GRANT SELECT, UPDATE  ON RideFlow.Rider_Profile TO 'rider_role'@'localhost';
GRANT SELECT          ON RideFlow.Driver        TO 'rider_role'@'localhost';
GRANT SELECT          ON RideFlow.Vehicle       TO 'rider_role'@'localhost';
GRANT SELECT, INSERT  ON RideFlow.RATING        TO 'rider_role'@'localhost';


GRANT SELECT           ON RideFlow.Ride         TO 'driver_role'@'localhost';
GRANT UPDATE           ON RideFlow.Ride         TO 'driver_role'@'localhost';
GRANT SELECT, UPDATE   ON RideFlow.Driver       TO 'driver_role'@'localhost';
GRANT SELECT, INSERT   ON RideFlow.RATING       TO 'driver_role'@'localhost';
GRANT SELECT           ON RideFlow.Payment      TO 'driver_role'@'localhost';
GRANT SELECT, INSERT   ON RideFlow.Payout       TO 'driver_role'@'localhost';


GRANT SELECT ON RideFlow.* TO 'support_role'@'localhost';
REVOKE DELETE ON RideFlow.* FROM 'support_role'@'localhost';


GRANT ALL PRIVILEGES ON RideFlow.* TO 'admin_role'@'localhost';

FLUSH PRIVILEGES;






SELECT r.Ride_Id, r.Pickup_Address, r.Dropoff_Address, r.Fare, r.Start_Time
FROM   Ride r
JOIN   Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
WHERE  rp.User_Id    = 1          
  AND  r.Ride_Status = 'Completed'
ORDER  BY r.Start_Time DESC;


SELECT u.Full_Name, d.Avg_Rating, d.Total_Trips, d.Availability_Status
FROM   Driver d
JOIN   User u ON d.User_Id = u.User_Id
WHERE  d.City = 'Islamabad'
ORDER  BY d.Avg_Rating DESC;


SELECT d.City, SUM(p.Amount) AS Total_Revenue
FROM   Payment p
JOIN   Ride ri    ON p.Ride_Id  = ri.Ride_Id
JOIN   Driver d   ON ri.Driver_Id = d.Driver_Id
WHERE  p.Status = 'Paid'
GROUP  BY d.City
ORDER  BY Total_Revenue DESC;


SELECT d.Driver_Id, u.Full_Name, AVG(rt.Score) AS Avg_Score
FROM   RATING rt
JOIN   Ride ri  ON rt.Ride_Id    = ri.Ride_Id
JOIN   Driver d ON ri.Driver_Id  = d.Driver_Id
JOIN   User   u ON d.User_Id     = u.User_Id
WHERE  rt.Rated_By_Role = 'Rider'
GROUP  BY d.Driver_Id, u.Full_Name
HAVING AVG(rt.Score) < 3.5;


SELECT u.Full_Name, COUNT(ri.Ride_Id) AS Trips_Completed
FROM   Ride ri
JOIN   Driver d ON ri.Driver_Id = d.Driver_Id
JOIN   User   u ON d.User_Id    = u.User_Id
WHERE  ri.Ride_Status = 'Completed'
GROUP  BY d.Driver_Id, u.Full_Name
ORDER  BY Trips_Completed DESC;


SELECT
    ri.Ride_Id,
    ur.Full_Name  AS Rider_Name,
    ud.Full_Name  AS Driver_Name,
    v.Make, v.Model, v.Vehicle_Type,
    ri.Pickup_Address, ri.Dropoff_Address,
    ri.Fare, ri.Ride_Status, ri.Start_Time
FROM Ride ri
INNER JOIN Rider_Profile rp ON ri.Rider_Id  = rp.Rider_Id
INNER JOIN User ur           ON rp.User_Id   = ur.User_Id
INNER JOIN Driver d          ON ri.Driver_Id = d.Driver_Id
INNER JOIN User ud           ON d.User_Id    = ud.User_Id
INNER JOIN Vehicle v         ON ri.Vehicle_Id= v.Vehicle_Id
ORDER BY ri.Start_Time DESC;


SELECT u.Full_Name, u.Email, COALESCE(COUNT(ri.Ride_Id), 0) AS Total_Rides
FROM   Rider_Profile rp
JOIN   User u ON rp.User_Id = u.User_Id
LEFT JOIN Ride ri ON ri.Rider_Id = rp.Rider_Id AND ri.Ride_Status = 'Completed'
GROUP  BY rp.Rider_Id, u.Full_Name, u.Email
ORDER  BY Total_Rides DESC;


SELECT ri.Ride_Id, ur.Full_Name AS Rider_Name, pc.Code, pc.Discount AS Discount_Pct, p.PromoCode_Disc AS Amount_Saved
FROM   Payment p
JOIN   Ride ri          ON p.Ride_Id      = ri.Ride_Id
JOIN   Rider_Profile rp ON ri.Rider_Id    = rp.Rider_Id
JOIN   User ur          ON rp.User_Id     = ur.User_Id
JOIN   PromoCode pc     ON p.PromoCode_Id = pc.PromoCode_Id
ORDER  BY p.Transaction_Date DESC;


SELECT p.Method, COUNT(*) AS Transactions, SUM(p.Amount) AS Total_Revenue
FROM   Payment p
WHERE  p.Status = 'Paid'
GROUP  BY p.Method;


SELECT
    ud.Full_Name AS Driver_Name,
    SUM(p.Amount) AS Gross_Revenue,
    SUM(p.Amount * p.Commission_Perc) AS Platform_Commission,
    SUM(p.Amount * (1 - p.Commission_Perc)) AS Driver_Net_Earnings
FROM Payment p
JOIN Ride ri  ON p.Ride_Id   = ri.Ride_Id
JOIN Driver d ON ri.Driver_Id= d.Driver_Id
JOIN User ud  ON d.User_Id   = ud.User_Id
WHERE p.Status = 'Paid'
GROUP BY d.Driver_Id, ud.Full_Name
ORDER BY Driver_Net_Earnings DESC;




INSERT INTO User (Full_Name, Email, Phone, Password_Hash, Role, Status)
VALUES ('Super Admin', 'admin@rideflow.pk', '03000000000',
        '$2b$10$placeholder_hash_replace_in_app', 'Admin', 'Active');



-- ═══════════════════════════════════════════════════════════════
-- ADDITIONAL QUERIES & FEATURES FOR RUBRIC COMPLIANCE
-- ═══════════════════════════════════════════════════════════════

-- Complaints table (mentioned in rubric ERD requirements)
CREATE TABLE IF NOT EXISTS Complaint (
    Complaint_Id   INT AUTO_INCREMENT PRIMARY KEY,
    Ride_Id        INT           NOT NULL,
    Filed_By       INT           NOT NULL,
    Against_User   INT           DEFAULT NULL,
    Subject        VARCHAR(200)  NOT NULL,
    Description    TEXT          NOT NULL,
    Status         ENUM('Open','Under Review','Resolved','Dismissed') NOT NULL DEFAULT 'Open',
    Filed_At       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Resolved_At    DATETIME      DEFAULT NULL,
    FOREIGN KEY (Ride_Id)      REFERENCES Ride(Ride_Id),
    FOREIGN KEY (Filed_By)     REFERENCES User(User_Id),
    FOREIGN KEY (Against_User) REFERENCES User(User_Id)
);

CREATE INDEX IF NOT EXISTS idx_complaint_ride ON Complaint(Ride_Id);

-- ─── ADDITIONAL SQL QUERIES (Rubric requirement demonstrations) ──────────────

-- Q1: All completed rides for a specific rider (Rider User_Id = 1), ordered by date
SELECT r.Ride_Id, r.Pickup_Address, r.Dropoff_Address, r.Fare, r.Start_Time, r.Distance_KM
FROM   Ride r
JOIN   Rider_Profile rp ON r.Rider_Id = rp.Rider_Id
WHERE  rp.User_Id    = 1
  AND  r.Ride_Status = 'Completed'
ORDER  BY r.Start_Time DESC;

-- Q2: All drivers in a city ordered by rating (city = 'Islamabad')
SELECT u.Full_Name, d.Avg_Rating, d.Total_Trips, d.Availability_Status, d.City
FROM   Driver d
JOIN   User u ON d.User_Id = u.User_Id
WHERE  d.City = 'Islamabad'
ORDER  BY d.Avg_Rating DESC;

-- Q3: Total revenue per city using SUM()
SELECT d.City, SUM(p.Amount) AS Total_Revenue, COUNT(p.Payment_Id) AS Total_Transactions
FROM   Payment p
JOIN   Ride ri    ON p.Ride_Id    = ri.Ride_Id
JOIN   Driver d   ON ri.Driver_Id = d.Driver_Id
WHERE  p.Status = 'Paid'
GROUP  BY d.City
ORDER  BY Total_Revenue DESC;

-- Q4: Drivers with AVG rating < 3.5 using HAVING
SELECT d.Driver_Id, u.Full_Name, AVG(rt.Score) AS Avg_Score, COUNT(rt.Rating_Id) AS Total_Ratings
FROM   RATING rt
JOIN   Ride ri   ON rt.Ride_Id    = ri.Ride_Id
JOIN   Driver d  ON ri.Driver_Id  = d.Driver_Id
JOIN   User u    ON d.User_Id     = u.User_Id
WHERE  rt.Rated_By_Role = 'Rider'
GROUP  BY d.Driver_Id, u.Full_Name
HAVING AVG(rt.Score) < 3.5;

-- Q5: Trips completed per driver using COUNT()
SELECT u.Full_Name, d.Driver_Id, COUNT(ri.Ride_Id) AS Trips_Completed
FROM   Ride ri
JOIN   Driver d ON ri.Driver_Id = d.Driver_Id
JOIN   User   u ON d.User_Id    = u.User_Id
WHERE  ri.Ride_Status = 'Completed'
GROUP  BY d.Driver_Id, u.Full_Name
ORDER  BY Trips_Completed DESC;

-- Q6: INNER JOIN full trip report – Riders, Rides, Drivers, Vehicles
SELECT
    ri.Ride_Id,
    ur.Full_Name  AS Rider_Name,
    ud.Full_Name  AS Driver_Name,
    v.Make, v.Model, v.Vehicle_Type,
    ri.Pickup_Address, ri.Dropoff_Address,
    ri.Fare, ri.Ride_Status, ri.Start_Time,
    ri.Distance_KM, ri.Surge_Multiplier
FROM Ride ri
INNER JOIN Rider_Profile rp ON ri.Rider_Id   = rp.Rider_Id
INNER JOIN User ur           ON rp.User_Id    = ur.User_Id
INNER JOIN Driver d          ON ri.Driver_Id  = d.Driver_Id
INNER JOIN User ud           ON d.User_Id     = ud.User_Id
INNER JOIN Vehicle v         ON ri.Vehicle_Id = v.Vehicle_Id
ORDER BY ri.Start_Time DESC;

-- Q7: LEFT JOIN – all riders including those who have NEVER completed a ride
SELECT u.Full_Name, u.Email, rp.City,
       COALESCE(COUNT(ri.Ride_Id), 0) AS Completed_Rides
FROM   Rider_Profile rp
JOIN   User u  ON rp.User_Id  = u.User_Id
LEFT JOIN Ride ri ON ri.Rider_Id = rp.Rider_Id AND ri.Ride_Status = 'Completed'
GROUP  BY rp.Rider_Id, u.Full_Name, u.Email, rp.City
ORDER  BY Completed_Rides DESC;

-- Q8: JOIN on Payments and PromoCodes – discount usage per ride
SELECT ri.Ride_Id, ur.Full_Name AS Rider_Name,
       pc.Code, pc.Discount AS Discount_Pct, p.PromoCode_Disc AS Amount_Saved,
       p.Amount AS Final_Amount, p.Method
FROM   Payment p
JOIN   Ride ri          ON p.Ride_Id      = ri.Ride_Id
JOIN   Rider_Profile rp ON ri.Rider_Id    = rp.Rider_Id
JOIN   User ur          ON rp.User_Id     = ur.User_Id
JOIN   PromoCode pc     ON p.PromoCode_Id = pc.PromoCode_Id
ORDER  BY p.Transaction_Date DESC;

-- Q9: Revenue breakdown by payment method
SELECT p.Method,
       COUNT(*)           AS Transactions,
       SUM(p.Amount)      AS Total_Revenue,
       AVG(p.Amount)      AS Avg_Fare
FROM   Payment p
WHERE  p.Status = 'Paid'
GROUP  BY p.Method;

-- Q10: Driver earnings and commissions
SELECT
    ud.Full_Name       AS Driver_Name,
    d.City,
    d.Total_Trips,
    SUM(p.Amount)                             AS Gross_Revenue,
    SUM(p.Amount * p.Commission_Perc)         AS Platform_Commission,
    SUM(p.Amount * (1 - p.Commission_Perc))   AS Driver_Net_Earnings,
    d.Wallet_Balance
FROM Payment p
JOIN Ride ri   ON p.Ride_Id    = ri.Ride_Id
JOIN Driver d  ON ri.Driver_Id = d.Driver_Id
JOIN User ud   ON d.User_Id    = ud.User_Id
WHERE p.Status = 'Paid'
GROUP BY d.Driver_Id, ud.Full_Name, d.City, d.Total_Trips, d.Wallet_Balance
ORDER BY Driver_Net_Earnings DESC;

-- Q11: Refund and dispute totals
SELECT
    COUNT(*) AS Total_Refunds,
    COALESCE(SUM(Amount), 0) AS Total_Refunded_Amount
FROM Payment
WHERE Status = 'Refunded';


