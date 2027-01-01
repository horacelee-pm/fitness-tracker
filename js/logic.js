// Pure calculations: no page access, no storage. Dates are local 'YYYY-MM-DD' strings.
(function () {
  const DAY_MS = 86400000;

  const pad = (n) => String(n).padStart(2, '0');
  const toDateString = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const yearOf = (date) => Number(date.slice(0, 4));

  // UTC arithmetic so daylight saving changes never add or drop a day.
  const dayNumber = (date) => {
    const [y, m, d] = date.split('-').map(Number);
    return Date.UTC(y, m - 1, d) / DAY_MS;
  };
  const dayOfYear = (date) => dayNumber(date) - dayNumber(`${date.slice(0, 4)}-01-01`) + 1;
  const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysInYear = (year) => dayOfYear(`${year}-12-31`);

  // Accepts "15,000" or "15000", plus up to `decimals` decimal places.
  // Returns null for anything else, including zero and amounts over max.
  function parseAmount(text, max, decimals = 0) {
    const clean = String(text).trim().replace(/,/g, '');
    const pattern = decimals ? new RegExp(`^(\\d+(\\.\\d{0,${decimals}})?|\\.\\d{1,${decimals}})$`) : /^\d+$/;
    if (!pattern.test(clean)) return null;
    const n = Number(clean);
    return n > 0 && n <= max ? n : null;
  }

  // Amounts have at most 2 decimals, so this removes floating-point residue from sums.
  const tidy = (n) => Math.round(n * 100) / 100;

  function roundUp(n, decimals) {
    const scale = 10 ** decimals;
    return Math.ceil(n * scale - 1e-9) / scale;
  }

  function totalsByDate(entries) {
    const totals = {};
    for (const e of entries) totals[e.date] = tidy((totals[e.date] || 0) + e.reps);
    return totals;
  }

  function computeStats(target, entries, today) {
    const year = yearOf(today);
    const jan1 = `${year}-01-01`;
    let yearToDate = 0;
    let todayReps = 0;
    for (const e of entries) {
      if (e.date < jan1 || e.date > today) continue;
      yearToDate += e.reps;
      if (e.date === today) todayReps += e.reps;
    }
    yearToDate = tidy(yearToDate);
    todayReps = tidy(todayReps);
    const length = daysInYear(year);
    const elapsed = dayOfYear(today); // includes today
    const daysLeft = length - elapsed + 1; // includes today
    const remaining = tidy(Math.max(0, target - yearToDate));

    return {
      year,
      yearToDate,
      todayReps,
      remaining,
      daysLeft,
      percent: (yearToDate / target) * 100,
      // Fixed for the whole day, so the target does not move as sets are logged.
      paceToday: tidy(Math.max(0, target - (yearToDate - todayReps))) / daysLeft,
      paceFromTomorrow: daysLeft > 1 ? remaining / (daysLeft - 1) : null,
      evenPace: target / length,
      // Compared with an even pace through yesterday, so a fresh morning is not "behind".
      aheadBy: yearToDate - (target * (elapsed - 1)) / length,
    };
  }

  const fromDayNumber = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);

  // Groups daily totals for the chart. Returns [{ start, end, total }] in date order.
  //   day:   30 days ending today (January 1 to 30 until then, so the axis holds still)
  //   week:  Sunday to Saturday, cut off at the ends of the year
  //   month: January to December
  function periods(view, totals, today) {
    const year = yearOf(today);
    const first = dayNumber(`${year}-01-01`);
    const last = dayNumber(`${year}-12-31`);
    const ranges = [];
    if (view === 'day') {
      const end = Math.max(dayNumber(today), first + 29);
      for (let n = end - 29; n <= end; n++) ranges.push([n, n]);
    } else if (view === 'week') {
      for (let n = first; n <= last;) {
        const weekday = new Date(n * DAY_MS).getUTCDay();
        const end = Math.min(n + 6 - weekday, last);
        ranges.push([n, end]);
        n = end + 1;
      }
    } else {
      for (let m = 1; m <= 12; m++) {
        const start = dayNumber(`${year}-${pad(m)}-01`);
        ranges.push([start, start + daysInMonth(year, m) - 1]);
      }
    }
    return ranges.map(([a, b]) => {
      let total = 0;
      for (let n = a; n <= b; n++) total += totals[fromDayNumber(n)] || 0;
      return { start: fromDayNumber(a), end: fromDayNumber(b), total: tidy(total) };
    });
  }

  // A round number at or above n that halves cleanly, for the top of an axis.
  function niceMax(n) {
    const scale = 10 ** Math.floor(Math.log10(n));
    return [1, 2, 3, 4, 5, 6, 8, 10].find((k) => k * scale >= n - 1e-9) * scale;
  }

  globalThis.TrackerLogic = {
    toDateString, yearOf, dayOfYear, daysInMonth, daysInYear,
    parseAmount, roundUp, totalsByDate, computeStats, periods, niceMax,
  };
})();
