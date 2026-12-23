# Checkups and vaccines due

Rules only so far: `assets/web/js/checkups.js`, tested in `test/checkups.test.js`. The page waits for Everett's pick of a layout, so nothing loads the file yet.

- **No record is "not sure", never "due".** Only a date, a rough answer or "never had it" can make something due.
- **A rough answer is a range.** "2 to 5 years ago" says due or up to date only when both ends agree.
- **The clinic's own next date wins** over any interval here.
- When the kind of test isn't known (colonoscopy or stool test), the answer stays "not sure" between the shortest and longest interval.
- Blood tests keep their intervals in `care.js`. Lumen never says to have or skip a vaccine: the page says to ask the doctor.

| Item | For | Interval | Source |
|---|---|---|---|
| Flu | everyone | each season, September to March | CDC adult schedule |
| Tetanus | everyone | 10 years | CDC |
| Hepatitis B | 19 to 59 | one series | CDC |
| Shingles | from 50 | 2 doses | CDC |
| Pneumonia | from 50 | once | CDC |
| RSV | from 75 | once | CDC |
| Blood pressure | everyone | yearly from 40, 3 to 5 years before | USPSTF 2021 |
| Colon cancer | 45 to 75 | colonoscopy 10 years, stool DNA 3, FIT 1 | USPSTF 2021 |
| Mammogram | women 40 to 74 | 2 years | USPSTF 2024 |
| Cervical | women 21 to 65 | Pap 3 years; HPV 5 years from 30 | USPSTF 2018 |
| Bone density | women from 65 | once, then ask | USPSTF 2025 |
| Lung scan | 50 to 80 who smoked | yearly, if a doctor agrees | USPSTF 2021 |
| Belly artery | men 65 to 75 who smoked | once | USPSTF 2019 |
| Hepatitis C, HIV | to 79, to 65 | once | USPSTF 2020, 2019 |
| Dentist, eyes | everyone | 1 year, 2 years | Lumen's guess |

Left out: COVID (US advice is changing, so ask a doctor or pharmacist), and vaccines only for some conditions, jobs or travel. The CDC schedule read on Dec 23 2026 was the 2025 one, amended April 2026.
