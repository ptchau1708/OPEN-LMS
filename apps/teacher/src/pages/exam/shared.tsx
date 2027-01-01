import { NavLink } from 'react-router';
import { EXAM_LEVEL_HINT, EXAM_LEVEL_LABEL, type Exam, type ExamLevel } from '@openedu/contracts';
import './exam.css';

export function ExamTabs({ exam }: { exam?: Exam | null }) {
  return (
    <nav className="ex-tabs" aria-label="Đề kiểm tra">
      <NavLink end to="/de-kiem-tra">Ma trận &amp; đề</NavLink>
      <NavLink to="/de-kiem-tra/thong-ke">Thống kê</NavLink>
      {exam?.id ? (
        <>
          <NavLink to={`/de-kiem-tra/${exam.id}/sua`}>Soạn đề</NavLink>
          <NavLink to={`/de-kiem-tra/${exam.id}/in`}>Bản in</NavLink>
          <NavLink to={`/de-kiem-tra/${exam.id}/ket-qua`}>Kết quả</NavLink>
        </>
      ) : null}
    </nav>
  );
}

export function LevelTag({ level }: { level: ExamLevel }) {
  return <span className={`ex-lv ex-lv--${level}`} title={EXAM_LEVEL_HINT[level]}>{EXAM_LEVEL_LABEL[level]}</span>;
}

export function fmtPoints(p: number): string {
  return String(Math.round(p * 100) / 100).replace('.', ',');
}
