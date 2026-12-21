import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CONFIG_PATH = resolve(__dirname, 'config.json');
const OUTPUT_PATH = resolve(__dirname, 'data', 'github.json');
const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';

const QUERY = `
query UserProfile($login: String!, $cursor: String) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    repositories(
      first: 100
      after: $cursor
      ownerAffiliations: OWNER
      privacy: PUBLIC
      isFork: false
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

async function graphqlRequest(token, query, variables) {
  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards-fetcher',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL API failed (${response.status}): ${body}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(
      `GitHub GraphQL errors: ${payload.errors.map((e) => e.message).join('; ')}`
    );
  }
  return payload.data;
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log(
      'No GITHUB_TOKEN set — skipping GitHub API fetch. Cards will render with sample data unless profile/data/github.json exists.'
    );
    process.exit(0);
  }

  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const username = config.github?.username?.trim();
  if (!username) {
    throw new Error('Missing github.username in profile/config.json');
  }

  let cursor = null;
  let userSnapshot = null;
  let totalStars = 0;
  let repoCount = 0;
  const languageMap = new Map();

  while (true) {
    const data = await graphqlRequest(token, QUERY, { login: username, cursor });
    const user = data?.user;
    if (!user) {
      throw new Error(`GitHub user "${username}" not found.`);
    }

    if (!userSnapshot) {
      userSnapshot = user;
      repoCount = user.repositories.totalCount;
    }

    for (const repo of user.repositories.nodes ?? []) {
      totalStars += repo.stargazerCount ?? 0;
      for (const edge of repo.languages?.edges ?? []) {
        const name = edge.node?.name;
        if (!name) continue;
        const prev = languageMap.get(name) ?? {
          name,
          size: 0,
          color: edge.node?.color ?? '#E1141A',
        };
        prev.size += edge.size ?? 0;
        languageMap.set(name, prev);
      }
    }

    const pageInfo = user.repositories.pageInfo;
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor) {
      break;
    }
    cursor = pageInfo.endCursor;
  }

  const totalLangBytes = [...languageMap.values()].reduce(
    (sum, item) => sum + item.size,
    0
  );
  const languages = [...languageMap.values()]
    .sort((a, b) => b.size - a.size)
    .map((item) => ({
      name: item.name,
      size: item.size,
      color: item.color,
      percent: totalLangBytes > 0 ? (item.size / totalLangBytes) * 100 : 0,
    }));

  const cc = userSnapshot.contributionsCollection;
  const calendar = {
    totalContributions: cc.contributionCalendar.totalContributions,
    weeks: cc.contributionCalendar.weeks.map((week) => ({
      contributionDays: week.contributionDays.map((day) => ({
        date: day.date,
        count: day.contributionCount,
        level: LEVEL_MAP[day.contributionLevel] ?? 0,
      })),
    })),
  };

  const result = {
    fetchedAt: new Date().toISOString(),
    username: userSnapshot.login,
    name: userSnapshot.name,
    stats: {
      commits:
        (cc.totalCommitContributions ?? 0) +
        (cc.restrictedContributionsCount ?? 0),
      prs: userSnapshot.pullRequests?.totalCount ?? 0,
      issues: userSnapshot.issues?.totalCount ?? 0,
      stars: totalStars,
      repos: repoCount,
      followers: userSnapshot.followers?.totalCount ?? 0,
    },
    languages,
    calendar,
  };

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.log(
    `Fetched GitHub data for @${result.username} -> ${resolve(ROOT, 'profile/data/github.json')}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
