@echo off
echo ===================================================
echo Starting PaL OTP Application...
echo The app will be available at: http://localhost:9000
echo ===================================================
start http://localhost:9000
python -m http.server 9000
pause
