// 第 5 回の運営シート「対戦表(5試合)」から、取り込み用の 大会.csv / 選手.csv / 試合.csv を作る。
//
// **DB も画面も触らない純粋な処理。** 読み込みと書き出しは scripts/fifth-sheet-to-csv.mjs。
// 仕様: docs/specs/2026-12-31-fifth-sheet-to-csv.md
//
// 運営シートは印刷用の見た目なので、セルの位置を決め打ちせず、見出しの文字（「１回目」「Aコート」
// 「1回戦①」「メンバー表」など）を探して読む。行や列が 1 つずれても読めるようにするため。
//
// できた 3 枚は、いつもの取り込み（import-competition.mjs）がもう一度全部検査する。
// ここで見るのは「シートの読み違い」と「名前と名簿の突き合わせ」だけ。

const STAGE_PRELIMINARY = '前哨戦';
const STAGE_TEAM = '団体戦';
/** 前哨戦は 4 回。団体戦のコートの中の順番は、そのあとの 5 から始める */
const PRELIMINARY_ROUNDS = 4;
/** 1 つの対戦の中での試合の並び（部の中で）。シートのオーダー表と同じ順 */
const POSITIONS = ['大将', '副将', '先鋒'];

/**
 * 全角の英数字・記号を半角にし、空白を除く。「１回目」「１部」「（１巡目）」を読むため。
 * NFKC は使わない。「1回戦①」の ① まで 1 に変えてしまい、①② の区別が消える。
 */
const normalize = (value) =>
  String(value ?? '')
    .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '');

/** @param {string[][]} grid @param {number} row @param {number} col */
const cellAt = (grid, row, col) => String(grid[row]?.[col] ?? '').trim();

/**
 * @typedef {{ name: string, number: number }} Team
 * @typedef {{
 *   name: string, heldOn: string, hallName: string, hallCourtCount: number, courtCount: number,
 *   teams: Team[], divisions: string[], stages: { name: string, format: string }[],
 *   gameCounts: { stage: string, division: string, count: number }[],
 * }} Competition
 * @typedef {{ playerNumber: number, name: string, team: string | null,
 *   levelComment: string, enthusiasm: string }} RosterPlayer
 * @typedef {{ teamLabel: string, team: Team, slot: number, division: string, display: string }} Member
 */

/**
 * @param {{ grid: string[][], competition: Competition, roster: RosterPlayer[], placeholder: boolean }} input
 *   placeholder: メンバー表がまだ「中日本A1」の仮の名前のとき、「中日本A の 1 番 = 名簿の 中日本A の 1 人目」
 *   として作る（手元で試すため。本番には使わない）
 * @returns {{ problems: string[], files: Record<'大会.csv' | '選手.csv' | '試合.csv', string> | null }}
 */
export function convertFifthDrawSheet({ grid, competition, roster, placeholder }) {
  /** @type {string[]} */
  const problems = [];

  for (const stage of [STAGE_PRELIMINARY, STAGE_TEAM]) {
    if (!competition.stages.some((s) => s.name === stage)) {
      problems.push(`いまの大会に段「${stage}」がありません`);
    }
  }

  const resolveTeam = teamResolver(competition.teams, problems);
  const members = readMembers(grid, resolveTeam, competition.divisions, problems);
  const playerOf = matchMembersToRoster(members, roster, placeholder, problems);

  /** シートの欄の名前（メンバー表の名前）から、出る人を引く */
  const lookup = (display, where) => {
    const member = members.byDisplay.get(display);
    if (member === undefined) {
      problems.push(`${where}の「${display}」がメンバー表にありません`);
      return null;
    }
    if (member === 'ambiguous') {
      problems.push(`${where}の「${display}」は、メンバー表に同じ名前が 2 人以上います`);
      return null;
    }
    const player = playerOf.get(member);
    return player ? { member, player } : null;
  };

  const preliminary = readPreliminary(grid, lookup, problems);
  const teamStage = readTeamStage(grid, resolveTeam, lookup, problems);

  if (problems.length > 0) return { problems, files: null };

  const matchLines = [
    ...preliminaryMatchLines(preliminary),
    ...teamStageMatchLines(teamStage, competition.divisions),
  ];

  return {
    problems,
    files: {
      '大会.csv': competitionCsv(competition),
      '選手.csv': playersCsv(roster, members, playerOf),
      '試合.csv': toCsv([MATCH_HEADER, ...matchLines]),
    },
  };
}

// ---------------------------------------------------------------- チーム

/**
 * シートの呼び名（「東」）から大会のチーム（「東日本」）を引く。
 * 同じ名前があればそれ、無ければ「その呼び名で始まるチーム」がちょうど 1 つのときだけ。
 * @param {Team[]} teams @param {string[]} problems
 */
function teamResolver(teams, problems) {
  /** @type {Map<string, Team | null>} */
  const cache = new Map();
  return (/** @type {string} */ label) => {
    if (cache.has(label)) return cache.get(label) ?? null;
    const exact = teams.find((team) => team.name === label);
    const prefixed = teams.filter((team) => team.name.startsWith(label));
    const team = exact ?? (prefixed.length === 1 ? prefixed[0] : null);
    if (team === null) {
      problems.push(`シートのチーム「${label}」が、いまの大会のどのチームか分かりません`);
    }
    cache.set(label, team);
    return team;
  };
}

// ---------------------------------------------------------------- メンバー表

/**
 * メンバー表を読む。見出し「メンバー表」の下に、チームの呼び名の行、
 * そのあとに「１部」などの区切りと「番号・名前…」の行が続く。
 */
function readMembers(grid, resolveTeam, divisions, problems) {
  /** @type {Member[]} */
  const list = [];
  /** @type {Map<string, Member | 'ambiguous'>} */
  const byDisplay = new Map();

  // メンバー表は他の表（前哨戦の結果など）と同じ行に並んでいるので、見出しより右の列だけを読む
  const titleRow = grid.findIndex((row) => row.some((cell) => normalize(cell) === 'メンバー表'));
  const titleCol =
    titleRow < 0 ? -1 : grid[titleRow].findIndex((cell) => normalize(cell) === 'メンバー表');
  if (titleRow < 0) {
    problems.push('シートに「メンバー表」が見つかりません');
    return { list, byDisplay };
  }

  // 見出しのすぐ下で、チームの呼び名が 2 つ以上並んだ行
  let headerRow = -1;
  /** @type {{ col: number, label: string, team: Team }[]} */
  let teamCols = [];
  for (let r = titleRow + 1; r < Math.min(grid.length, titleRow + 5) && headerRow < 0; r += 1) {
    const cols = (grid[r] ?? [])
      .map((cell, col) => ({ col, label: String(cell).trim() }))
      .filter(({ col, label }) => col >= titleCol && label !== '');
    if (cols.length >= 2) {
      headerRow = r;
      teamCols = cols.map(({ col, label }) => ({ col, label, team: resolveTeam(label) }));
    }
  }
  if (headerRow < 0 || teamCols.some((c) => c.team === null)) {
    if (headerRow < 0) problems.push('メンバー表のチームの見出しが見つかりません');
    return { list, byDisplay };
  }

  const firstTeamCol = teamCols[0].col;
  let division = null;
  for (let r = headerRow + 1; r < grid.length; r += 1) {
    const label = normalize(cellAt(grid, r, firstTeamCol));
    if (/^\d+部$/.test(label)) {
      division = label;
      if (!divisions.includes(division)) {
        problems.push(`メンバー表の部「${division}」が、いまの大会にありません`);
      }
      continue;
    }
    const slot = Number(normalize(cellAt(grid, r, firstTeamCol - 1)));
    if (!Number.isInteger(slot) || slot < 1 || division === null) continue;

    for (const { col, label, team } of teamCols) {
      const display = cellAt(grid, r, col);
      if (display === '') {
        problems.push(`メンバー表の ${label} の ${slot} 番が空です`);
        continue;
      }
      const member = {
        teamLabel: label,
        team: /** @type {Team} */ (team),
        slot,
        division,
        display,
      };
      list.push(member);
      byDisplay.set(display, byDisplay.has(display) ? 'ambiguous' : member);
    }
  }
  if (list.length === 0) problems.push('メンバー表に選手がいません');
  return { list, byDisplay };
}

/**
 * メンバー表の 1 人 1 人を、名簿の人（選手番号）に結びつける。
 * 名前は全角半角と空白の違いを無視して、同じチームの中で探す。
 * @param {{ list: Member[] }} members @param {RosterPlayer[]} roster
 * @param {boolean} placeholder @param {string[]} problems
 */
function matchMembersToRoster(members, roster, placeholder, problems) {
  /** @type {Map<Member, RosterPlayer>} */
  const playerOf = new Map();
  /** @type {Map<RosterPlayer, Member>} */
  const memberOf = new Map();

  for (const member of members.list) {
    const teamRoster = roster.filter((player) => player.team === member.team.name);
    const where = `メンバー表の ${member.teamLabel} の ${member.slot} 番「${member.display}」`;

    let player;
    if (placeholder) {
      player = teamRoster[member.slot - 1];
      if (!player) {
        problems.push(
          `${where}にあたる人が、名簿の ${member.team.name} にいません（${teamRoster.length} 人）`
        );
        continue;
      }
    } else {
      const found = teamRoster.filter((p) => normalize(p.name) === normalize(member.display));
      if (found.length === 0) {
        problems.push(
          `${where}が、名簿の ${member.team.name} にいません。名前の書き方を名簿と揃えてください`
        );
        continue;
      }
      if (found.length > 1) {
        problems.push(`${where}と同じ名前の人が、名簿の ${member.team.name} に 2 人以上います`);
        continue;
      }
      player = found[0];
    }

    const already = memberOf.get(player);
    if (already) {
      problems.push(
        `${where}と ${already.teamLabel} の ${already.slot} 番が、名簿の同じ人（${player.name}）になっています`
      );
      continue;
    }
    memberOf.set(player, member);
    playerOf.set(member, player);
  }
  return playerOf;
}

// ---------------------------------------------------------------- 前哨戦

/**
 * 前哨戦の表を読む。左端に「１回目」〜「４回目」、その上の行に「Aコート」、さらに上に「１部」。
 * 各コートは「A側 2 人・VS・B側 2 人」、2 行下に「審判 ◯◯・◯◯」（先に書いた人が主審）。
 */
function readPreliminary(grid, lookup, problems) {
  /** @type {{ round: number, row: number }[]} */
  const rounds = [];
  grid.forEach((row, r) => {
    const match = /^(\d+)回目$/.exec(normalize(row[1]));
    if (match) rounds.push({ round: Number(match[1]), row: r });
  });
  if (rounds.length !== PRELIMINARY_ROUNDS) {
    problems.push(
      `前哨戦の「◯回目」の行が ${rounds.length} 行です（${PRELIMINARY_ROUNDS} 行のはず）`
    );
    return [];
  }

  const courtRow = findRowAbove(grid, rounds[0].row, (cell) =>
    /^[A-J]コート$/.test(normalize(cell))
  );
  const divisionRow = findRowAbove(grid, courtRow, (cell) => /^\d+部$/.test(normalize(cell)));
  if (courtRow < 0 || divisionRow < 0) {
    problems.push('前哨戦の「Aコート」「１部」の見出しが見つかりません');
    return [];
  }

  const divisionCols = headerCols(grid[divisionRow], (cell) => /^\d+部$/.test(cell));
  const courts = headerCols(grid[courtRow], (cell) => /^[A-J]コート$/.test(cell)).map(
    ({ col, text }) => ({
      col,
      court: text[0],
      division: [...divisionCols].reverse().find((d) => d.col <= col)?.text ?? '',
    })
  );

  const matches = [];
  for (const { round, row } of rounds) {
    for (const { col, court, division } of courts) {
      const where = `前哨戦 ${round}回目 ${court}コート`;
      const sideA = [cellAt(grid, row, col), cellAt(grid, row, col + 1)];
      const sideB = [cellAt(grid, row, col + 3), cellAt(grid, row, col + 4)];
      if ([...sideA, ...sideB].some((name) => name === '')) {
        problems.push(`${where}に空の欄があります`);
        continue;
      }
      const referee = /^審判\s*(.+?)\s*・\s*(.+?)$/.exec(cellAt(grid, row + 2, col));
      if (!referee) {
        problems.push(`${where}の 2 行下に「審判 ◯◯・◯◯」がありません`);
        continue;
      }
      matches.push({
        round,
        court,
        division,
        sideA: sideA.map((name) => lookup(name, where)),
        sideB: sideB.map((name) => lookup(name, where)),
        umpire: lookup(referee[1], `${where}の審判`),
        lineJudge: lookup(referee[2], `${where}の審判`),
        where,
      });
    }
  }
  return matches;
}

// ---------------------------------------------------------------- 団体戦

/**
 * 団体戦を読む。2 つの表を突き合わせる。
 * - オーダー表: 左端に「1回戦 大将」など。部ごと・チームごとに 2 人ずつ
 * - 対戦結果: 「1回戦①（A〜Eコート）」の下に チームA・vs・チームB、部ごとのコートと巡目、
 *   その下に先鋒戦・副将戦・大将戦の順で「主 ◯◯ 線 ◯◯」
 */
function readTeamStage(grid, resolveTeam, lookup, problems) {
  /** @type {Map<string, string[]>} 「回戦|位置|部|チームの呼び名」→ 2 人 */
  const orders = new Map();
  let orderTop = -1;
  grid.forEach((row, r) => {
    const match = /^(\d+)回戦(大将|副将|先鋒)$/.exec(normalize(row[1]));
    if (!match) return;
    if (orderTop < 0) orderTop = r;
    const teamRow = orderTop - 1;
    const divisionRow = orderTop - 2;
    const divisionCols = headerCols(grid[divisionRow], (cell) => /^\d+部$/.test(cell));
    divisionCols.forEach(({ col, text: division }, index) => {
      const end = divisionCols[index + 1]?.col ?? col + 9;
      for (let c = col; c < end; c += 1) {
        const label = cellAt(grid, teamRow, c);
        if (label === '') continue;
        orders.set(`${match[1]}|${match[2]}|${division}|${label}`, [
          cellAt(grid, r, c),
          cellAt(grid, r, c + 1),
        ]);
      }
    });
  });
  if (orderTop < 0) {
    problems.push('団体戦のオーダー表（「1回戦 大将」の行）が見つかりません');
    return [];
  }

  // 対戦結果の見出し（オーダー表の部の見出しと同じ行にある）
  const headerRow = orderTop - 2;
  const ties = headerCols(grid[headerRow], (cell) => /^\d+回戦[①②]/.test(cell)).map(
    ({ col, text }) => {
      const [, round, mark] = /^(\d+)回戦([①②])/.exec(text) ?? [];
      return { col, round: Number(round), mark, label: `${round}回戦${mark}` };
    }
  );
  if (ties.length === 0) {
    problems.push('団体戦の対戦結果（「1回戦①」の見出し）が見つかりません');
    return [];
  }

  // 先鋒戦・副将戦・大将戦の行。審判の欄がどの試合のものかを、この行で決める
  /** @type {{ row: number, position: string }[]} */
  const positionRows = [];
  grid.forEach((row, r) => {
    for (const cell of row) {
      const match = /^(大将|副将|先鋒)戦$/.exec(normalize(cell));
      if (match && r > headerRow) {
        positionRows.push({ row: r, position: match[1] });
        break;
      }
    }
  });

  const matches = [];
  for (const tie of ties) {
    const teamALabel = cellAt(grid, headerRow + 1, tie.col);
    const teamBLabel = cellAt(grid, headerRow + 1, tie.col + 4);
    if (
      normalize(cellAt(grid, headerRow + 1, tie.col + 2)) !== 'vs' ||
      !teamALabel ||
      !teamBLabel
    ) {
      problems.push(`団体戦 ${tie.label} の「チーム vs チーム」が読めません`);
      continue;
    }
    const teamA = resolveTeam(teamALabel);
    const teamB = resolveTeam(teamBLabel);
    if (!teamA || !teamB) continue;

    for (let k = 0; k < 3; k += 1) {
      const col = tie.col + k * 2;
      const division = normalize(cellAt(grid, headerRow + 3, col));
      const courtSpec = normalize(cellAt(grid, headerRow + 2, col));
      const placements = parseCourtSpec(courtSpec);
      const where = `団体戦 ${tie.label} ${division}`;
      if (placements === null) {
        problems.push(`${where}のコートの書き方「${courtSpec}」が読めません`);
        continue;
      }

      /** @type {Map<string, { umpire: string, lineJudge: string }>} */
      const referees = new Map();
      for (let r = headerRow + 4; r < grid.length; r += 1) {
        const referee = /^主\s*(.+?)\s*\n\s*線\s*(.+?)$/.exec(cellAt(grid, r, col));
        if (!referee) continue;
        const position = [...positionRows].reverse().find((p) => p.row < r)?.position;
        if (position) referees.set(position, { umpire: referee[1], lineJudge: referee[2] });
      }

      for (const position of POSITIONS) {
        const placement = placements.get(position);
        const pairA = orders.get(`${tie.round}|${position}|${division}|${teamALabel}`);
        const pairB = orders.get(`${tie.round}|${position}|${division}|${teamBLabel}`);
        const referee = referees.get(position);
        const at = `${where} ${position}`;
        if (!placement) {
          problems.push(`${at}のコートが書かれていません`);
          continue;
        }
        if (!pairA || !pairB || [...pairA, ...pairB].some((name) => name === '')) {
          problems.push(`${at}の出る人が、オーダー表から読めません`);
          continue;
        }
        if (!referee) {
          problems.push(`${at}の審判（主・線）が見つかりません`);
          continue;
        }
        matches.push({
          tie,
          teamA,
          teamB,
          division,
          position,
          court: placement.court,
          wave: placement.wave,
          sideA: pairA.map((name) => lookup(name, at)),
          sideB: pairB.map((name) => lookup(name, at)),
          umpire: lookup(referee.umpire, `${at}の審判`),
          lineJudge: lookup(referee.lineJudge, `${at}の審判`),
        });
      }
    }
  }
  return matches;
}

/**
 * 「副将A・先鋒B(1巡目)／大将D(2巡目)」を、位置 → { コート, 巡目 } にする。読めなければ null。
 * @param {string} spec 空白を除いて半角にしたもの
 */
function parseCourtSpec(spec) {
  /** @type {Map<string, { court: string, wave: number }>} */
  const placements = new Map();
  for (const segment of spec.split('/')) {
    const match = /^(.+)\((\d)巡目\)$/.exec(segment);
    if (!match) return null;
    for (const part of match[1].split('・')) {
      const placed = /^(大将|副将|先鋒)([A-J])$/.exec(part);
      if (!placed) return null;
      placements.set(placed[1], { court: placed[2], wave: Number(match[2]) });
    }
  }
  return placements;
}

// ---------------------------------------------------------------- 試合.csv

const MATCH_HEADER = [
  '段',
  '対戦',
  '対戦の順番',
  'チームA',
  'チームB',
  '部',
  '対戦の中の順番',
  'コート',
  'コートの中の順番',
  'A1',
  'A2',
  'B1',
  'B2',
  '主審',
  '線審',
];

const numberOf = (entry) => String(entry.player.playerNumber);

/**
 * 前哨戦は 1 試合ごとに相手のチームが変わる。同じ 2 チームの試合を 1 つの対戦にまとめる
 * （リーグの段では同じ 2 チームの対戦を 2 つ作れないため）。A 側はチームの番号が小さいほう。
 */
function preliminaryMatchLines(matches) {
  const resolved = matches.map((match) => {
    const teamOfA = match.sideA[0].member.team;
    const teamOfB = match.sideB[0].member.team;
    const flipped = teamOfA.number > teamOfB.number;
    return {
      ...match,
      teamA: flipped ? teamOfB : teamOfA,
      teamB: flipped ? teamOfA : teamOfB,
      sideA: flipped ? match.sideB : match.sideA,
      sideB: flipped ? match.sideA : match.sideB,
    };
  });

  const pairKey = (m) => `${m.teamA.number}-${m.teamB.number}`;
  const pairs = [...new Map(resolved.map((m) => [pairKey(m), m])).values()].sort(
    (x, y) => x.teamA.number - y.teamA.number || x.teamB.number - y.teamB.number
  );

  const lines = [];
  pairs.forEach((pair, pairIndex) => {
    const inPair = resolved
      .filter((m) => pairKey(m) === pairKey(pair))
      .sort((x, y) => x.round - y.round || x.court.localeCompare(y.court));
    inPair.forEach((match, index) => {
      lines.push([
        STAGE_PRELIMINARY,
        `${pair.teamA.name} 対 ${pair.teamB.name}`,
        String(pairIndex + 1),
        pair.teamA.name,
        pair.teamB.name,
        match.division,
        String(index + 1),
        match.court,
        String(match.round),
        ...match.sideA.map(numberOf),
        ...match.sideB.map(numberOf),
        numberOf(match.umpire),
        numberOf(match.lineJudge),
      ]);
    });
  });
  return lines;
}

/**
 * 団体戦。「コートの中の順番」は全コート共通の回の番号にする（前哨戦が 1〜4、
 * 1回戦の 1 巡目が 5、2 巡目が 6 … 3回戦の 2 巡目が 10。マイページはこの番号で並べる）。
 * 対戦の中の順番は 部 → 大将・副将・先鋒。
 */
function teamStageMatchLines(matches, divisions) {
  const tieOrder = (tie) => (tie.round - 1) * 2 + (tie.mark === '①' ? 1 : 2);
  const sorted = [...matches].sort(
    (x, y) =>
      tieOrder(x.tie) - tieOrder(y.tie) ||
      divisions.indexOf(x.division) - divisions.indexOf(y.division) ||
      POSITIONS.indexOf(x.position) - POSITIONS.indexOf(y.position)
  );
  /** @type {Map<string, number>} */
  const countInTie = new Map();
  return sorted.map((match) => {
    const index = (countInTie.get(match.tie.label) ?? 0) + 1;
    countInTie.set(match.tie.label, index);
    return [
      STAGE_TEAM,
      match.tie.label,
      String(tieOrder(match.tie)),
      match.teamA.name,
      match.teamB.name,
      match.division,
      String(index),
      match.court,
      String(PRELIMINARY_ROUNDS + (match.tie.round - 1) * 2 + match.wave),
      ...match.sideA.map(numberOf),
      ...match.sideB.map(numberOf),
      numberOf(match.umpire),
      numberOf(match.lineJudge),
    ];
  });
}

// ---------------------------------------------------------------- 大会.csv・選手.csv

const FORMAT_LABEL = { league: 'リーグ', knockout: 'トーナメント' };

/** @param {Competition} competition */
function competitionCsv(competition) {
  return toCsv([
    ['種類', '名前', '値'],
    ['大会', competition.name, competition.heldOn],
    ['会場', competition.hallName, String(competition.hallCourtCount)],
    ['面数', '', String(competition.courtCount)],
    ...competition.teams.map((team) => ['チーム', team.name, String(team.number)]),
    ...competition.divisions.map((division) => ['部', division, '']),
    ...competition.stages.map((stage) => [
      '段',
      stage.name,
      FORMAT_LABEL[stage.format] ?? stage.format,
    ]),
    ...competition.gameCounts.map((g) => ['ゲーム数', `${g.stage}/${g.division}`, String(g.count)]),
  ]);
}

/**
 * 名簿の順番・自己紹介はそのまま。部だけメンバー表の位置から入れる
 * （入れ直すと名簿は 選手.csv のとおりに作り直されるため、全員を書く）。
 */
function playersCsv(roster, members, playerOf) {
  /** @type {Map<number, string>} */
  const divisionByNumber = new Map();
  for (const member of members.list) {
    const player = playerOf.get(member);
    if (player) divisionByNumber.set(player.playerNumber, member.division);
  }
  return toCsv([
    ['選手番号', '名前', 'チーム', '部', 'レベル感', '意気込み'],
    ...roster.map((player) => [
      String(player.playerNumber),
      player.name,
      player.team ?? '',
      divisionByNumber.get(player.playerNumber) ?? '',
      player.levelComment,
      player.enthusiasm,
    ]),
  ]);
}

// ---------------------------------------------------------------- 共通

/** 見出しの行から、条件に合う欄の列と文字（半角・空白なし）を返す */
function headerCols(row, test) {
  return (row ?? [])
    .map((cell, col) => ({ col, text: normalize(cell) }))
    .filter(({ text }) => text !== '' && test(text));
}

/** start より上で、条件に合う欄がある最初の行。無ければ -1 */
function findRowAbove(grid, start, test) {
  for (let r = start - 1; r >= 0; r -= 1) {
    if ((grid[r] ?? []).some(test)) return r;
  }
  return -1;
}

/** @param {string[][]} rows */
function toCsv(rows) {
  const quote = (value) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return `${rows.map((row) => row.map(quote).join(',')).join('\n')}\n`;
}
