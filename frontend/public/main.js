// 로컬 테스트 시에는 localhost 주소를 쓰고, 백엔드를 클라우드(Render, Railway 등)에 배포하면 그 주소로 변경하세요.
const API_URL = 'http://localhost:5000/api'; 

let currentUser = null;
// 파일 최상단 변수 선언부에 현재 열람실 변수 추가
let currentRoom = '제1열람실';

// 드롭다운 변경 시 실행될 함수 추가
function changeRoom() {
    currentRoom = document.getElementById('room-select').value;
    loadSeats(); // 바뀐 열람실 정보로 다시 불러오기
}


// 회원가입
async function register() {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const studentNo = document.getElementById('studentNo').value;

    const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, studentNo })
    });
    const data = await res.json();
    alert(data.success ? '회원가입 성공! 로그인해 주세요.' : data.message);
}

// 로그인
async function login() {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;

    const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    
    if (data.success) {
        currentUser = data.user;
        document.getElementById('auth-section').style.display = 'none';
        document.getElementById('booking-section').style.display = 'block';
        document.getElementById('welcome-msg').innerText = `${currentUser.username}님 환영합니다!`;
        loadSeats();
    } else {
        alert(data.message);
    }
}

// 좌석 불러오기
// 기존 loadSeats 함수 전체를 아래 코드로 교체하세요.

// 좌석 불러오기 및 렌더링
async function loadSeats() {
    // URL 끝에 ?room=제1열람실 처럼 파라미터를 붙여서 백엔드로 전송
    const res = await fetch(`${API_URL}/seats?room=${currentRoom}`);
    const seats = await res.json();
    
    const grid = document.getElementById('seat-grid');
    grid.innerHTML = '';
    
    seats.forEach(seat => {
        const div = document.createElement('div');
        
        const isMySeat = currentUser && seat.reserved_by === currentUser.user_id;
        const isAdmin = currentUser && currentUser.username === 'admin'; // 관리자 여부 체크
        
        if (seat.is_available) {
            div.className = 'seat available';
            div.innerText = `${seat.seat_id}번\n(공석)`;
            div.onclick = () => reserveSeat(seat.seat_id);
            
        } else if (isMySeat) {
            div.className = 'seat my-seat';
            div.innerText = `${seat.seat_id}번\n(내 자리)\n`;
            
            const returnBtn = document.createElement('button');
            returnBtn.innerText = '반납';
            // ... (기존 내 자리 반납 버튼 스타일 적용) ...
            returnBtn.onclick = (e) => { e.stopPropagation(); returnSeat(seat.seat_id); };
            div.appendChild(returnBtn);
            
        } else {
            div.className = 'seat occupied';
            div.innerText = `${seat.seat_id}번\n(${seat.reserved_username}님)\n`;
            
            // ★ 관리자 계정일 경우, 다른 사람이 쓰는 자리에도 '강제 반납' 버튼 추가 ★
            if (isAdmin) {
                const forceReturnBtn = document.createElement('button');
                forceReturnBtn.innerText = '강제 반납';
                forceReturnBtn.style.marginTop = '8px';
                forceReturnBtn.style.padding = '3px 8px';
                forceReturnBtn.style.fontSize = '11px';
                forceReturnBtn.style.backgroundColor = '#000'; // 검은색 버튼으로 구별
                forceReturnBtn.style.color = '#fff';
                forceReturnBtn.style.border = 'none';
                forceReturnBtn.style.borderRadius = '4px';
                forceReturnBtn.style.cursor = 'pointer';
                
                forceReturnBtn.onclick = (e) => {
                    e.stopPropagation();
                    forceReturnSeat(seat.seat_id);
                };
                div.appendChild(forceReturnBtn);
            }
        }
        
        grid.appendChild(div);
    });
}

// 아래쪽에 관리자 전용 강제 반납 호출 함수를 추가합니다.
async function forceReturnSeat(seatId) {
    if (!confirm(`[관리자 권한] ${seatId}번 좌석을 강제로 반납시키겠습니까?`)) return;
    
    const res = await fetch(`${API_URL}/admin/force-return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId: currentUser.username, seatId }) // adminId 전송
    });
    const data = await res.json();
    
    alert(data.message);
    loadSeats();
}


// 아래쪽에 반납 처리 함수를 새로 추가하세요.
async function returnSeat(seatId) {
    if (!currentUser) return alert('로그인이 필요합니다.');
    
    if (!confirm(`${seatId}번 좌석을 반납하시겠습니까?`)) return;
    
    const res = await fetch(`${API_URL}/return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.user_id, seatId })
    });
    const data = await res.json();
    
    alert(data.message);
    loadSeats(); // 화면 쇄신
}

// 좌석 예약하기
async function reserveSeat(seatId) {
    if (!currentUser) return alert('로그인이 필요합니다.');
    
    const res = await fetch(`${API_URL}/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUser.user_id, seatId })
    });
    const data = await res.json();
    
    alert(data.message);
    loadSeats(); // 예약 후 상태 갱신
}

function logout() {
    currentUser = null;
    document.getElementById('auth-section').style.display = 'block';
    document.getElementById('booking-section').style.display = 'none';
}