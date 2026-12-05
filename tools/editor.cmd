@echo off
rem choki editor: double-click to write blog posts on this PC (see tools/editor.py)
cd /d "%~dp0.."
python tools/editor.py %*
if errorlevel 1 pause
