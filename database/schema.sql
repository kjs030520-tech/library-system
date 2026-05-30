-- 1. 테이블 삭제 (초기화용)
DROP TABLE IF EXISTS Reservations;
DROP TABLE IF EXISTS Seats;
DROP TABLE IF EXISTS Users;

-- 2. 회원 테이블 생성
CREATE TABLE Users (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    student_no VARCHAR(20) NOT NULL
);

-- 3. 좌석 테이블 생성
CREATE TABLE Seats (
    seat_id INT PRIMARY KEY,
    room_name VARCHAR(50) NOT NULL,
    is_available BOOLEAN DEFAULT TRUE
);

-- 4. 예약 테이블 생성
CREATE TABLE Reservations (
    reservation_id SERIAL PRIMARY KEY,
    user_id INT REFERENCES Users(user_id),
    seat_id INT REFERENCES Seats(seat_id),
    reserved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) DEFAULT 'ACTIVE'
);

TRUNCATE TABLE Seats CASCADE;

-- 제1열람실 (1~20번)
INSERT INTO Seats (seat_id, room_name, is_available)
SELECT i, '제1열람실', TRUE FROM generate_series(1, 20) AS i;

-- 제2열람실 (21~40번)
INSERT INTO Seats (seat_id, room_name, is_available)
SELECT i, '제2열람실', TRUE FROM generate_series(21, 40) AS i;

-- 제3열람실 (41~60번)
INSERT INTO Seats (seat_id, room_name, is_available)
SELECT i, '제3열람실', TRUE FROM generate_series(41, 60) AS i;