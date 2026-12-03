@echo off
if not exist "%USERPROFILE%\POS-data\certs\ca.crt" (
  echo Run start.bat once first.
  pause
  exit /b 1
)
certutil -user -addstore Root "%USERPROFILE%\POS-data\certs\ca.crt"
echo Done. Close all browser windows and open https://localhost:8443
pause
