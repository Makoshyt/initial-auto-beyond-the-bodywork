/**
 * Editorial content of the "How it works" section: general engine concepts in en and pt-BR.
 *
 * - `sourceRefs` are ids of references declared by the IVF manifest; an id that the package
 *   does not declare is not cited (howItWorks.ts).
 * - Everything starts "unverified". Change a status to "verified" only after a person has
 *   checked the text, in both languages, against the cited source.
 * - Texts about each component are not here: they come from the package itself.
 */
import type { IvfLocalizedText, IvfStatus } from "../../../../../packages/ivf/src/index.js";

export type StrokeId = "intake" | "compression" | "power" | "exhaust";

/** Localized in both interface languages, not only in English. */
export type BilingualText = IvfLocalizedText & { "pt-BR": string };

export interface EngineTopic {
  id: "four-stroke-cycle" | "dohc-16-valves";
  title: BilingualText;
  paragraphs: readonly BilingualText[];
  /** The strokes of the cycle, in order; their names come from the interface locale. */
  strokes?: readonly { id: StrokeId; text: BilingualText }[];
  status: IvfStatus;
  sourceRefs: readonly string[];
}

export const FOUR_STROKE_TOPIC: EngineTopic = {
  id: "four-stroke-cycle",
  title: { en: "The four-stroke Otto cycle", "pt-BR": "O ciclo Otto de quatro tempos" },
  paragraphs: [
    {
      en: "Each cylinder repeats four strokes. A stroke is one trip of the piston between its top and bottom positions, so the full cycle takes two turns of the crankshaft (720°) and only one of the four strokes produces work.",
      "pt-BR":
        "Cada cilindro repete quatro tempos. Um tempo é um percurso do pistão entre a posição mais alta e a mais baixa, então o ciclo completo leva duas voltas do virabrequim (720°) e só um dos quatro tempos produz trabalho.",
    },
  ],
  strokes: [
    {
      id: "intake",
      text: {
        en: "The intake valves open and the descending piston draws in the mixture of air and fuel.",
        "pt-BR": "As válvulas de admissão se abrem e o pistão, ao descer, aspira a mistura de ar e combustível.",
      },
    },
    {
      id: "compression",
      text: {
        en: "All valves are closed and the rising piston compresses the mixture, which raises its pressure and temperature.",
        "pt-BR":
          "Todas as válvulas ficam fechadas e o pistão, ao subir, comprime a mistura, o que eleva a pressão e a temperatura.",
      },
    },
    {
      id: "power",
      text: {
        en: "A spark ignites the mixture near the end of compression. The hot gases expand and push the piston down, turning the crankshaft.",
        "pt-BR":
          "Uma centelha inflama a mistura perto do fim da compressão. Os gases quentes se expandem e empurram o pistão para baixo, girando o virabrequim.",
      },
    },
    {
      id: "exhaust",
      text: {
        en: "The exhaust valves open and the rising piston pushes the burned gases out of the cylinder.",
        "pt-BR": "As válvulas de escape se abrem e o pistão, ao subir, expulsa os gases queimados do cilindro.",
      },
    },
  ],
  status: "unverified",
  sourceRefs: ["heywood-ice-fundamentals"],
};

export const DOHC_16_VALVES_TOPIC: EngineTopic = {
  id: "dohc-16-valves",
  title: { en: "DOHC with 16 valves", "pt-BR": "DOHC de 16 válvulas" },
  paragraphs: [
    {
      en: "DOHC stands for double overhead camshaft: two camshafts sit in the cylinder head, one for the intake valves and one for the exhaust valves. Each camshaft turns once per cycle, at half the speed of the crankshaft.",
      "pt-BR":
        "DOHC é a sigla em inglês para duplo comando de válvulas no cabeçote: dois comandos ficam no cabeçote, um para as válvulas de admissão e outro para as de escape. Cada comando gira uma vez por ciclo, na metade da rotação do virabrequim.",
    },
    {
      en: "With four valves per cylinder, two for intake and two for exhaust, four cylinders add up to 16 valves. Two smaller valves can offer more flow area than a single large one, which helps the engine breathe at high speed, and they leave room for a spark plug near the centre of the chamber.",
      "pt-BR":
        "Com quatro válvulas por cilindro, duas de admissão e duas de escape, quatro cilindros somam 16 válvulas. Duas válvulas menores podem oferecer mais área de passagem do que uma única grande, o que ajuda o motor a respirar em alta rotação, e deixam espaço para a vela perto do centro da câmara.",
    },
  ],
  status: "unverified",
  sourceRefs: ["toyota-4age-repair-manual", "heywood-ice-fundamentals"],
};
