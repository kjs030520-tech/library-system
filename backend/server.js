const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const pool = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

// 1. 회원가입 API
app.post('/api/auth/register', async (req, res) => {
  const { username, password, studentNo } = req.body;
  const forbiddenNames = ['admin', 'root', 'manager', 'sysadmin'];
  if (forbiddenNames.includes(username.toLowerCase())) {
    return res.status(403).json({ success: false, message: '해당 아이디는 시스템 예약어로 사용할 수 없습니다.' });
  }
  try {
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    
    const result = await pool.query(
      'INSERT INTO Users (username, password_hash, student_no) VALUES ($1, $2, $3) RETURNING user_id, username',
      [username, passwordHash, studentNo]
    );
    res.status(201).json({ success: true, user: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(400).json({ success: false, message: '이미 존재하는 아이디입니다.' });
  }
});

// 2. 로그인 API
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (username === 'admin') {
    const adminPassword = process.env.ADMIN_PASSWORD; 
    
    // 만약 .env에 비밀번호가 설정되어 있지 않으면 보안을 위해 로그인을 차단합니다.
    if (!adminPassword) {
      return res.status(500).json({ success: false, message: '서버 환경변수 오류: 관리자 비밀번호가 설정되지 않았습니다.' });
    }

    if (password === adminPassword) {
      return res.json({ success: true, user: { user_id: 0, username: 'admin' } }); 
    } else {
      return res.status(400).json({ success: false, message: '관리자 비밀번호가 틀렸습니다.' });
    }
  }
  try {
    const result = await pool.query('SELECT * FROM Users WHERE username = $1', [username]);
    if (result.rows.length === 0) {
      return res.status(400).json({ success: false, message: '유저를 찾을 수 없습니다.' });
    }
    
    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: '비밀번호가 일치하지 않습니다.' });
    }
    
    res.json({ success: true, user: { user_id: user.user_id, username: user.username } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: '서버 오류' });
  }
});

// 기존 3. 좌석 상태 조회 API를 아래 코드로 수정하세요.
app.get('/api/seats', async (req, res) => {
  const room = req.query.room || '제1열람실'; 
  
  try {
    const result = await pool.query(`
      SELECT 
        s.seat_id, 
        s.room_name, 
        s.is_available, 
        r.user_id as reserved_by,
        u.username as reserved_username  -- Users 테이블에서 아이디를 가져옵니다.
      FROM Seats s
      LEFT JOIN Reservations r ON s.seat_id = r.seat_id AND r.status = 'ACTIVE'
      LEFT JOIN Users u ON r.user_id = u.user_id  -- 예약자 정보와 회원 정보를 조인합니다.
      WHERE s.room_name = $1
      ORDER BY s.seat_id ASC
    `, [room]);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// 4. 좌석 예약 API 
app.post('/api/reserve', async (req, res) => {
  const { userId, seatId } = req.body;
  
  // pool에서 커넥션을 직접 클라이언트 단위로 가져옵니다. (트랜잭션 격리를 위해 필수)
  const client = await pool.connect();
  
  try {
    // 트랜잭션 시작
    await client.query('BEGIN');
    
    // [동시성 제어] 해당 좌석 행(Row)에 Lock을 걸어 다른 사용자가 동시에 수정하지 못하게 차단합니다.
    const seatCheck = await client.query(
      'SELECT is_available FROM Seats WHERE seat_id = $1 FOR UPDATE',
      [seatId]
    );
    
    if (seatCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(444).json({ success: false, message: '존재하지 않는 좌석입니다.' });
    }
    
    // 이미 예약된 좌석인지 백엔드 내부 검증
    if (!seatCheck.rows[0].is_available) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: '이미 다른 사용자가 예약한 좌석입니다.' });
    }
    
    // 1단계: 좌석 테이블 상태 변경
    await client.query('UPDATE Seats SET is_available = FALSE WHERE seat_id = $1', [seatId]);
    
    // 2단계: 예약 기록 생성
    await client.query(
      "INSERT INTO Reservations (user_id, seat_id, status) VALUES ($1, $2, 'ACTIVE')",
      [userId, seatId]
    );
    
    // 모든 작업이 성공하면 안전하게 Commit
    await client.query('COMMIT');
    res.json({ success: true, message: '예약이 완료되었습니다.' });
    
  } catch (err) {
    // 도중에 하나라도 실패하면 롤백하여 데이터 무결성 보존
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ success: false, message: '예약 도중 에러가 발생하여 취소되었습니다.' });
  } finally {
    // 커넥션 반환
    client.release();
  }
});
// 5. 좌석 반납 API (★★트랜잭션 적용★★)
app.post('/api/return', async (req, res) => {
  const { userId, seatId } = req.body;
  
  const client = await pool.connect();
  
  try {
    // 트랜잭션 시작
    await client.query('BEGIN');
    
    // [동시성 제어] 해당 예약 데이터가 유효하고 현재 ACTIVE 상태인지 검증하며 락을 봅니다.
    const resCheck = await client.query(
      "SELECT * FROM Reservations WHERE seat_id = $1 AND user_id = $2 AND status = 'ACTIVE' FOR UPDATE",
      [seatId, userId]
    );
    
    if (resCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: '본인이 예약한 사용 중인 좌석이 아닙니다.' });
    }
    
    // 1단계: 좌석 테이블의 상태를 다시 예약 가능(TRUE) 상태로 변경
    await client.query('UPDATE Seats SET is_available = TRUE WHERE seat_id = $1', [seatId]);
    
    // 2단계: 예약 기록 테이블의 상태를 'RETURNED'(반납됨)으로 변경
    await client.query(
      "UPDATE Reservations SET status = 'RETURNED' WHERE seat_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
      [seatId, userId]
    );
    
    // 모든 작업이 성공하면 확정
    await client.query('COMMIT');
    res.json({ success: true, message: '좌석 반납이 완료되었습니다.' });
    
  } catch (err) {
    // 하나라도 실패하면 안전하게 롤백
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ success: false, message: '반납 처리 중 서버 오류가 발생했습니다.' });
  } finally {
    // 연결 반환
    client.release();
  }
});

app.post('/api/admin/force-return', async (req, res) => {
  const { adminId, seatId } = req.body;
  
  // 프론트엔드에서 보낸 요청자가 진짜 관리자 계정인지 1차 확인 (보안)
  if (adminId !== 'admin') {
    return res.status(403).json({ success: false, message: '관리자 권한이 없습니다.' });
  }

  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    // 1. 해당 좌석의 현재 'ACTIVE' 상태인 예약 기록을 찾아 락(Lock)을 겁니다. (누구의 예약이든 상관없음)
    const resCheck = await client.query(
      "SELECT * FROM Reservations WHERE seat_id = $1 AND status = 'ACTIVE' FOR UPDATE",
      [seatId]
    );
    
    if (resCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: '현재 사용 중인 좌석이 아닙니다.' });
    }
    
    // 2. 좌석 상태를 공석으로 변경
    await client.query('UPDATE Seats SET is_available = TRUE WHERE seat_id = $1', [seatId]);
    
    // 3. 예약 상태를 강제 반납됨(RETURNED_BY_ADMIN)으로 변경하여 기록을 남김
    await client.query(
      "UPDATE Reservations SET status = 'RETURNED_BY_ADMIN' WHERE seat_id = $1 AND status = 'ACTIVE'",
      [seatId]
    );
    
    await client.query('COMMIT');
    res.json({ success: true, message: `${seatId}번 좌석을 강제 반납 처리했습니다.` });
    
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ success: false, message: '강제 반납 처리 중 오류가 발생했습니다.' });
  } finally {
    client.release();
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`서버가 포트 ${PORT}에서 실행 중입니다.`));