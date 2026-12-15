# Lumen 0.51.2

More fixes so numbers from Health Connect stay right.

- **Nights and heart numbers update too.** Like active calories in 0.51.1, a night's sleep, overnight heart rate, HRV, resting heart rate, breathing rate, blood oxygen and temperature from Health Connect could keep the first, incomplete read (for example one taken before the Oura app had finished writing the night). Each check now replaces them with the newer read. The ring's own readings, an Oura export, Gadgetbridge and your own entries are still never replaced.
- **No more shrinking week-old days.** The quiet check reads the last 7 days counting back from now, so its oldest day only had the hours after this time of day. That partial count could replace the real steps for that day. The oldest days of a short read now change nothing.
- **Daytime stress works with Health Connect days.** Health Connect's daytime heart rate average was saved in the same place the ring keeps its 5-minute readings, which broke the daytime stress and restorative-time numbers added in 0.51.0. It has its own place now, and saved days are moved over.
- **Gadgetbridge steps stay.** Health Connect could replace steps that came from a Gadgetbridge import.
