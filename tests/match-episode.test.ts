import assert from "node:assert/strict";
import test from "node:test";
import { matchesEpisode } from "@/src/libs/trackers/match-episode";

const severance = { title: "Severance", season: 2, episode: 5 };

const MATCHES: [string, { title: string; season: number; episode: number }][] =
  [
    ["Severance.S02E05.1080p.WEB.h264-GRP", severance],
    ["Severance S02E05 Trojan's Horse 720p", severance],
    ["Severance.2022.S02E05.2160p", severance],
    ["severance 2x05 HDTV", severance],
    ["www.Example.org - Severance S02E05", severance],
    ["Severance S02E04E05 1080p", severance],
    ["Severance S02E04-E06 1080p", severance],
    ["Severance S02E04-06 1080p", severance],
    [
      "The.Office.US.S03E01.mkv",
      { title: "The Office (2005)", season: 3, episode: 1 },
    ],
    [
      "Greys Anatomy S21E03",
      { title: "Grey's Anatomy", season: 21, episode: 3 },
    ],
    ["Law.and.Order.S24E10", { title: "Law & Order", season: 24, episode: 10 }],
    [
      "Marvels.Agents.of.S.H.I.E.L.D.S01E02",
      { title: "Marvel's Agents of SHIELD", season: 1, episode: 2 },
    ],
    ["Pokemon S01E05", { title: "Pokémon", season: 1, episode: 5 }],
    [
      "One.Piece.S01E1105.1080p",
      { title: "One Piece", season: 1, episode: 1105 },
    ],
    [
      "[SubsPlease] Sousou no Frieren - 05 (1080p) [ABCD].mkv",
      { title: "Sousou no Frieren", season: 1, episode: 5 },
    ],
    [
      "[Group] Oshi no Ko S2 - 05 [1080p]",
      { title: "Oshi no Ko", season: 2, episode: 5 },
    ],
    [
      "[Group] Sousou no Frieren (Frieren: Beyond Journey's End) S01E05",
      { title: "Frieren: Beyond Journey's End", season: 1, episode: 5 },
    ],
    [
      "Sousou no Frieren / Frieren S01E05",
      { title: "Frieren", season: 1, episode: 5 },
    ],
  ];

const REJECTS: typeof MATCHES = [
  ["Severance.S02E04.1080p", severance],
  ["Severance.S01E05.1080p", severance],
  ["Severance.S02.COMPLETE.1080p", severance],
  ["Severance.S02E15.1080p", severance],
  ["Severance.S02E50.1080p", severance],
  ["Severance.S02E04-1080p", severance],
  ["Severance Aftershow S02E05", severance],
  ["Star.Trek.Discovery.S01E05", { title: "Star Trek", season: 1, episode: 5 }],
  [
    "[Group] Oshi no Ko S2 - 05 [1080p]",
    { title: "Oshi no Ko", season: 1, episode: 5 },
  ],
  ["Severance", severance],
  ["", severance],
];

for (const [name, query] of MATCHES) {
  test(`matches: ${name}`, () =>
    assert.equal(matchesEpisode(name, query), true));
}
for (const [name, query] of REJECTS) {
  test(`rejects: ${name || "(empty)"} for ${query.title} ${query.season}x${query.episode}`, () =>
    assert.equal(matchesEpisode(name, query), false));
}
