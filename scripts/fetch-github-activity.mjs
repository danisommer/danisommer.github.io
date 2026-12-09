import { writeFile } from "node:fs/promises";

const OUTPUT = "data/github-activity.json";
const ENDPOINT = "https://api.github.com/graphql";
const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const QUERY = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
    }
  }
}`;

class ActivityFetchError extends Error {}

const [login] = process.argv.slice(2);

try {
  await fetchActivity(login, process.env.GITHUB_TOKEN);
} catch (error) {
  if (!(error instanceof ActivityFetchError)) throw error;
  console.error(`✗ ${error.message}`);
  process.exit(1);
}

/**
 * Grava em data/github-activity.json o calendário de contribuições dos últimos 12 meses de um usuário, lido da API
 * GraphQL do GitHub com o token de GITHUB_TOKEN. Falha (código 1) sem token, com resposta de erro ou formato inesperado.
 */
async function fetchActivity(login, token) {
  if (!login) throw new ActivityFetchError("uso: GITHUB_TOKEN=… node scripts/fetch-github-activity.mjs <usuário>");
  if (!token) throw new ActivityFetchError("GITHUB_TOKEN não definido");

  const collection = await queryCollection(login, token);
  const calendar = collection.contributionCalendar;
  const activity = {
    login,
    generatedAt: new Date().toISOString(),
    total: calendar.totalContributions,
    weeks: calendar.weeks.map((week) => week.contributionDays.map(toDay)),
  };

  await writeFile(OUTPUT, `${JSON.stringify(activity)}\n`);
  console.log(
    `${OUTPUT}: ${activity.total} contribuições em ${activity.weeks.length} semanas ` +
      `(${collection.restrictedContributionsCount} privadas contadas só como número)`
  );
}

async function queryCollection(login, token) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "portfolio-deploy" },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });
  if (!response.ok) throw new ActivityFetchError(`${ENDPOINT}: HTTP ${response.status} ${await response.text()}`);

  const { data, errors } = await response.json();
  if (errors?.length) throw new ActivityFetchError(`${ENDPOINT}: ${errors.map((error) => error.message).join("; ")}`);
  if (!data?.user) throw new ActivityFetchError(`usuário "${login}" não encontrado`);
  return data.user.contributionsCollection;
}

function toDay({ date, weekday, contributionCount, contributionLevel }) {
  const level = LEVELS[contributionLevel];
  if (level === undefined) throw new ActivityFetchError(`${date}: nível "${contributionLevel}" desconhecido`);
  return { date, weekday, count: contributionCount, level };
}
