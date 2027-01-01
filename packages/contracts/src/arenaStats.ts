/** Thống kê leo tháp, đấu 1–1, giải đấu của lớp và từng em (SQL 66, docs/DAU_TRUONG.md mục 6). */
import type { FlowerRange } from './flowers';
import type { DuelOutcome } from './duel';
import type { ArenaScope, CupStatus } from './arena';
import type { SubjectId } from './subjects';

/** Luật leo tháp: mỗi tầng 3 câu, sai 3 câu thì hết lượt. Bản SQL: cột floors của v2.tower_runs. */
export const TOWER_PER_FLOOR = 3;
export const TOWER_HEARTS = 3;
/** Số tầng đã qua. Câu sai thứ ba làm dừng ở giữa tầng nên tầng đó không tính. */
export const towerFloors = (answered: number, correct: number): number =>
  Math.floor((answered - correct >= TOWER_HEARTS ? Math.max(answered - 1, 0) : answered) / TOWER_PER_FLOOR);

export type ArenaPlay = 'thap' | 'dau' | 'giai';
/** Khoảng thời gian [from, to), để trống = từ trước tới nay. */
export type ArenaRange = FlowerRange;

export interface TowerTotals { runs: number; /** Tầng cao nhất. */ best: number; /** Tổng số tầng đã qua. */ floors: number; answered: number; correct: number }
export interface DuelTotals {
  played: number; wins: number; draws: number; losses: number;
  /** Trong đó bao nhiêu trận đấu với bạn Robo. */
  bot: number;
  answered: number; correct: number;
  /** Tổng thời gian trả lời (ms). */
  ms: number;
}
export interface CupTotals { cups: number; /** Trận có thi đấu, không tính lượt miễn đấu. */ played: number; wins: number; champion: number; runnerUp: number; third: number; answered: number; correct: number }
export interface ArenaPupilTotals { userId: string; /** Lần chơi gần nhất trong đợt. */ lastAt?: string; tower: TowerTotals; duel: DuelTotals; cup: CupTotals }

/** Đúng sai gộp theo trò, môn, kĩ năng đầu tiên của câu. */
export interface ArenaTally { play: ArenaPlay; subject: SubjectId; skill?: string; n: number; correct: number; /** Số em đã trả lời. */ pupils?: number }
/** Số lượt chơi trong một ngày (YYYY-MM-DD, giờ Việt Nam). Trận giữa hai bạn cùng lớp là hai lượt. */
export interface ArenaDay { day: string; tower: number; duel: number; cup: number; pupils: number }
export interface ArenaClassStats { pupils: ArenaPupilTotals[]; tallies: ArenaTally[]; days: ArenaDay[] }

/** Một lượt leo tháp. done = hết ba trái tim; không có = em thoát giữa chừng. */
export interface TowerRun { id: string; at: string; floors: number; answered: number; correct: number; done: boolean }
export interface ArenaDuelRow {
  id: string; at: string; subject: SubjectId; bot: boolean; outcome: DuelOutcome;
  opponent: string; opponentClass?: string;
  total: number; correct: number; opponentCorrect: number; points: number; opponentPoints: number;
  /** Ai rời trận giữa chừng. */
  left?: 'em' | 'ban';
}
export type CupPlace = 'vo-dich' | 'a-quan' | 'hang-ba';
export interface ArenaCupRow {
  id: string; title: string; at: string; subject: SubjectId; scope: ArenaScope; status: CupStatus; rounds: number;
  place?: CupPlace; /** Dừng ở vòng mấy. */ outRound?: number;
  played: number; wins: number; answered: number; correct: number;
}
export interface ArenaPupilStats { totals: ArenaPupilTotals; tallies: ArenaTally[]; runs: TowerRun[]; duels: ArenaDuelRow[]; cups: ArenaCupRow[] }

export interface ArenaStatsService {
  /** Cả lớp trong một đợt (thầy/cô của lớp). */
  classStats(classId: string, range: ArenaRange): Promise<ArenaClassStats>;
  /** Một em trong một đợt (thầy/cô của em). */
  pupilStats(studentId: string, range: ArenaRange): Promise<ArenaPupilStats>;
  /** Em mở trang Leo tháp: khép lượt đang dở, trả tầng cao nhất em từng lên. */
  towerOpen(): Promise<{ best: number }>;
}
