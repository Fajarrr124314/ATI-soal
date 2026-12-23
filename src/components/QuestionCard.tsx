import React from 'react';
import type { QuestionItem, SessionId } from '../types';

interface QuestionCardProps {
  question: QuestionItem;
  displayIndex: number;
  totalQuestions: number;
  session: SessionId;
  selectedAnswer?: string;
  isShuffled: boolean;
  themeColor: string;
  sessionOptionLabels?: Record<string, string>;
  onSelectAnswer: (questionId: number, answer: string) => void;
}

export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  displayIndex,
  totalQuestions,
  session,
  selectedAnswer,
  isShuffled,
  themeColor,
  sessionOptionLabels,
  onSelectAnswer,
}) => {
  const isAnswered = !!selectedAnswer;
  const trimmedPrompt = (question.prompt || '').trim();
  const hasCustomPrompt =
    trimmedPrompt.length > 0 && trimmedPrompt.toLowerCase() !== `nomor ${question.id}`;

  const getOptionLabel = (opt: string): string => {
    const custom = question.optionLabels?.[opt] ?? sessionOptionLabels?.[opt];
    if (custom && custom.trim()) return custom.trim();

    if (session === 2) {
      if (opt === 'B') return 'Beda (B)';
      if (opt === 'S') return 'Sama (S)';
      return opt;
    }
    if (session === 3) {
      const descriptions: Record<string, string> = {
        SS: 'Sangat Setuju',
        S: 'Setuju',
        TS: 'Tidak Setuju',
        STS: 'Sangat Tidak Setuju',
      };
      return descriptions[opt] || opt;
    }
    return `Pilihan ${opt}`;
  };

  // Use vertical list layout for Sesi 1, or for Sesi 2/3 when any option label is long or many options
  const hasLongOptionLabel = question.options.some((opt) => {
    const lbl = getOptionLabel(opt);
    return lbl.length > 26;
  });
  const useVerticalList = session === 1 || hasLongOptionLabel || question.options.length > 5;

  const renderPillContent = (opt: string) => {
    const lbl = getOptionLabel(opt);
    if (session === 2) {
      return <span>{lbl}</span>;
    }
    return (
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{opt}</div>
        {lbl !== opt && <div className="option-pill-sub">{lbl}</div>}
      </div>
    );
  };

  return (
    <div
      id={`question-card-${question.id}`}
      className={`gform-card question-card ${isAnswered ? 'active' : ''}`}
      style={{
        borderLeftColor: isAnswered ? themeColor : undefined,
        scrollMarginTop: '80px',
      }}
    >
      <div className="question-header" style={{ marginBottom: hasCustomPrompt ? 10 : 16 }}>
        <div className="question-num-tag">
          <span
            className="question-num-badge"
            style={{
              backgroundColor: isAnswered ? themeColor : '#e8eaf6',
              color: isAnswered ? '#ffffff' : themeColor,
            }}
          >
            {question.id}
          </span>
          <span>Nomor {question.id}</span>
        </div>

        {isShuffled && (
          <span className="question-shuffled-info">
            Tampil ke-{displayIndex + 1} dari {totalQuestions}
          </span>
        )}
      </div>

      {hasCustomPrompt && (
        <div
          style={{
            fontSize: 15,
            fontWeight: 500,
            color: 'var(--text-main)',
            lineHeight: 1.55,
            marginBottom: 14,
            whiteSpace: 'pre-line',
            wordBreak: 'break-word',
          }}
        >
          {trimmedPrompt}
        </div>
      )}

      {useVerticalList ? (
        // Classic Google Forms Radio Row (handles custom multi-word choices cleanly)
        <div className="question-options-list">
          {question.options.map((opt) => {
            const isSelected = selectedAnswer === opt;
            const lbl = getOptionLabel(opt);
            return (
              <div
                key={opt}
                className={`option-row ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectAnswer(question.id, opt)}
                style={{
                  backgroundColor: isSelected ? 'var(--primary-light)' : undefined,
                  borderColor: isSelected ? themeColor : undefined,
                }}
              >
                <div
                  className="option-radio-circle"
                  style={{ borderColor: isSelected ? themeColor : undefined }}
                >
                  <div
                    className="option-radio-dot"
                    style={{
                      transform: isSelected ? 'scale(1)' : 'scale(0)',
                      backgroundColor: themeColor,
                    }}
                  />
                </div>
                <div className="option-label" style={{ wordBreak: 'break-word' }}>
                  <strong>{opt}</strong>
                  {lbl && lbl !== opt ? ` — ${lbl}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        // Grid pill touch-buttons for compact options in Sesi 2 & Sesi 3
        <div className="options-pill-grid">
          {question.options.map((opt) => {
            const isSelected = selectedAnswer === opt;
            return (
              <button
                type="button"
                key={opt}
                className={`option-pill ${isSelected ? 'selected' : ''}`}
                style={
                  isSelected
                    ? {
                        backgroundColor: themeColor,
                        borderColor: themeColor,
                        color: '#ffffff',
                      }
                    : {}
                }
                onClick={() => onSelectAnswer(question.id, opt)}
              >
                {renderPillContent(opt)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
