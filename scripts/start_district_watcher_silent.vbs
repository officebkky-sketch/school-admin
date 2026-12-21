Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool"
WshShell.Run "cmd /c python ""C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool\scripts\district_watcher.py"" >> ""C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool\scripts\district_watcher.log"" 2>&1", 0, False
