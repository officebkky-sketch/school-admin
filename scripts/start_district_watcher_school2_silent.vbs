Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool"
WshShell.Run "cmd /c python ""C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool\scripts\district_watcher.py"" --port 9224 --profile-dir ""C:\Users\bkky9\.myoffice_school2_data"" --env-file "".env.school2.local"" --school-name ""วัดท่าควาย"" >> ""C:\Users\bkky9\OneDrive\Desktop\school-admin-multischool\scripts\district_watcher_school2.log"" 2>&1", 0, False
