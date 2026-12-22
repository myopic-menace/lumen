/* The clock at noon today, still ticking, for page tests written for the middle of the day. Between midnight and 3 AM
   Lumen is still on the day before, so those tests failed whenever a check or a release ran at night. Require it first. */
var Real = Date, noon = new Real(), off;
noon.setHours(12, 0, 0, 0); off = noon.getTime() - Real.now();
class Noon extends Real {
  constructor() { if (arguments.length) super(...arguments); else super(Real.now() + off); }
  static now() { return Real.now() + off; }
}
global.Date = Noon;
