@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Bếp Sáu
cd /d "%~dp0"
set "NOBROWSER="
if /i "%~1"=="--no-browser" set "NOBROWSER=1"

echo ==============================================
echo    Bếp Sáu - web đặt cơm trưa văn phòng
echo ==============================================
echo.

rem ---- 1. Node.js ----
where node >nul 2>&1
if errorlevel 1 goto no_node

rem ---- Web đang chạy sẵn thì chỉ mở trình duyệt ----
call :port 5173
if errorlevel 1 goto check_mysql
node -e "fetch('http://localhost:5173/api/config',{signal:AbortSignal.timeout(4000)}).then(r=>r.json()).then(c=>{if(!c.clock||!c.slots)process.exit(1)}).catch(()=>process.exit(1))"
if errorlevel 1 goto busy_web
echo Bếp Sáu đang chạy, mở trình duyệt...
if not defined NOBROWSER start "" http://localhost:5173
goto :eof

rem ---- 2. MySQL ----
:check_mysql
call :port 3306
if not errorlevel 1 goto mysql_ok
set "XAMPP="
for %%D in (C D E F) do if not defined XAMPP if exist "%%D:\xampp\mysql\bin\mysqld.exe" set "XAMPP=%%D:\xampp"
if not defined XAMPP goto no_mysql
echo [1/4] Đang bật MySQL của XAMPP ở %XAMPP% ...
start "MySQL cho Bếp Sáu - đừng đóng khi đang dùng web" /min "%XAMPP%\mysql\bin\mysqld.exe" --defaults-file="%XAMPP%\mysql\bin\my.ini" --standalone
set /a tries=0
:wait_mysql
ping -n 2 127.0.0.1 >nul
call :port 3306
if not errorlevel 1 goto mysql_ok
set /a tries+=1
if %tries% lss 30 goto wait_mysql
echo [LỖI] MySQL không bật được sau 30 giây.
echo        Mở XAMPP Control Panel, bấm Start ở dòng MySQL và xem thông báo lỗi.
goto fail
:mysql_ok
echo [1/4] MySQL đang chạy.

rem ---- 3. Cấu hình và thư viện ----
if not exist "server\.env" copy "server\.env.example" "server\.env" >nul
if not exist "node_modules\" goto install
if not exist "server\node_modules\" goto install
if not exist "client\node_modules\" goto install
echo [2/4] Thư viện đã cài.
goto check_db
:install
echo [2/4] Cài thư viện lần đầu, mất vài phút...
call npm run install:all
if errorlevel 1 goto fail

rem ---- 4. Cơ sở dữ liệu ----
:check_db
pushd server
node src\db\check.js
set "DBST=%errorlevel%"
popd
if "%DBST%"=="2" goto do_reset
if not "%DBST%"=="0" goto db_fail
echo [3/4] Giữ nguyên dữ liệu hiện có.
goto run
:do_reset
echo [3/4] Đang nạp dữ liệu demo...
call npm run db:reset
if errorlevel 1 goto fail

rem ---- 5. Chạy web ----
:run
if not defined API_PORT for /f "tokens=1,2 delims==" %%A in (server\.env) do if /i "%%A"=="API_PORT" set "API_PORT=%%B"
if not defined API_PORT set "API_PORT=4000"
call :port %API_PORT%
if errorlevel 1 goto start_dev
echo Cổng %API_PORT% đang bận. Tìm cổng khác cho máy chủ...
for /f %%P in ('node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"') do set "API_PORT=%%P"
:start_dev
set "VITE_DEV_API=http://127.0.0.1:%API_PORT%"
echo [4/4] Đang bật web. Trình duyệt sẽ tự mở http://localhost:5173
echo.
echo      Giữ cửa sổ này mở trong lúc dùng web.
echo      Muốn tắt web: bấm Ctrl+C hoặc đóng cửa sổ này.
echo.
if not defined NOBROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){try{(New-Object Net.Sockets.TcpClient('localhost',5173)).Close();Start-Process 'http://localhost:5173';break}catch{Start-Sleep 1}}"
call npm run dev
goto :eof

rem ---- Lỗi ----
:busy_web
echo [LỖI] Cổng 5173 đang bận hoặc Bếp Sáu chưa kết nối được máy chủ. Kiểm tra cửa sổ đang chạy rồi thử lại.
goto fail
:no_node
echo [LỖI] Máy chưa cài Node.js.
echo        Tải bản LTS tại https://nodejs.org, cài xong thì chạy lại file này.
goto fail
:no_mysql
echo [LỖI] Không thấy MySQL đang chạy và không tìm thấy XAMPP ở C:\xampp, D:\xampp, E:\xampp, F:\xampp.
echo        Hãy bật MySQL của bạn, cổng 3306, rồi chạy lại file này.
goto fail
:db_fail
echo [LỖI] Kiểm tra cấu hình kết nối và tên cơ sở dữ liệu trong server\.env
goto fail
:fail
echo.
pause
exit /b 1

rem Trả về 0 nếu có chương trình đang nghe ở cổng %1
:port
netstat -ano | findstr /r /c:":%1 .*LISTENING" >nul
exit /b %errorlevel%
