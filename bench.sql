-- bench.sql
-- 1. 랜덤 유저 ID와 랜덤 좌석 ID 생성
\set userId random(1, 100)
\set seatId random(1, 60)

-- 2. 예약 트랜잭션 시작
BEGIN;

-- 3. Row Lock (행 수준 잠금) 획득
SELECT is_available FROM Seats WHERE seat_id = :seatId FOR UPDATE;

-- 4. 상태 업데이트 및 기록 생성
UPDATE Seats SET is_available = FALSE WHERE seat_id = :seatId;
INSERT INTO Reservations (user_id, seat_id, status) VALUES (:userId, :seatId, 'ACTIVE');

-- 5. 트랜잭션 확정
COMMIT;