// Deterministic sample data used ONLY when profile/data/github.json is absent.
// Cards using this data display a "Sample data" label.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatDate(d) {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function buildSampleGithubData(username = 'Shachithra') {
  const rand = mulberry32(20261221);

  // Build 53 full weeks ending on today's UTC date
  const today = new Date();
  const endUtc = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );

  // Start on the Sunday 52 weeks prior
  const startUtc = new Date(endUtc);
  startUtc.setUTCDate(startUtc.getUTCDate() - 52 * 7 - endUtc.getUTCDay());

  const weeks = [];
  let cursor = new Date(startUtc);
  let totalContributions = 0;

  // Create a memorable 21-day longest streak in the middle of the year and a 6-day current streak
  const allDays = [];
  while (cursor <= endUtc) {
    allDays.push(new Date(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const longestStart = Math.max(0, allDays.length - 125);
  const longestEnd = longestStart + 20; // 21-day streak
  const currentStart = Math.max(0, allDays.length - 6); // 6-day current streak

  let currentWeek = [];
  for (let i = 0; i < allDays.length; i++) {
    const d = allDays[i];
    const dow = d.getUTCDay();
    let count = 0;

    if (i >= longestStart && i <= longestEnd) {
      count = 3 + Math.floor(rand() * 11);
    } else if (i === longestStart - 1 || i === longestEnd + 1) {
      count = 0;
    } else if (i >= currentStart) {
      count = 2 + Math.floor(rand() * 8);
    } else if (i === currentStart - 1) {
      count = 0;
    } else {
      const activeChance = dow === 0 || dow === 6 ? 0.42 : 0.68;
      if (rand() < activeChance) {
        const r = rand();
        if (r < 0.45) count = 1 + Math.floor(rand() * 2);
        else if (r < 0.78) count = 3 + Math.floor(rand() * 4);
        else if (r < 0.93) count = 7 + Math.floor(rand() * 5);
        else count = 12 + Math.floor(rand() * 7);
      }
    }

    const level =
      count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 9 ? 3 : 4;
    totalContributions += count;

    currentWeek.push({
      date: formatDate(d),
      count,
      level,
    });

    if (currentWeek.length === 7 || i === allDays.length - 1) {
      weeks.push({ contributionDays: currentWeek });
      currentWeek = [];
    }
  }

  return {
    isSample: true,
    username,
    stats: {
      commits: 842,
      prs: 64,
      issues: 39,
      stars: 128,
      repos: 27,
      followers: 54,
    },
    languages: [
      { name: 'TypeScript', size: 410000, color: '#3178C6', percent: 41 },
      { name: 'JavaScript', size: 240000, color: '#F1E05A', percent: 24 },
      { name: 'CSS', size: 130000, color: '#563D7C', percent: 13 },
      { name: 'Python', size: 110000, color: '#3572A5', percent: 11 },
      { name: 'HTML', size: 70000, color: '#E34C26', percent: 7 },
      { name: 'Shell', size: 40000, color: '#89E051', percent: 4 },
    ],
    calendar: {
      totalContributions,
      weeks,
    },
  };
}
