import { useState } from 'react'
import { Bot, Check, Copy, User } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '../../lib/cn'
import { BX_OVERLAY_TRANSITION } from '../../lib/motion'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

export interface ChatMessageBubbleProps {
  message: ChatMessage
}

export function ChatMessageBubble({ message }: ChatMessageBubbleProps) {
  const [copied, setCopied] = useState(false)
  const isUser = message.role === 'user'

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={BX_OVERLAY_TRANSITION}
      aria-label={`${isUser ? 'User' : 'Assistant'} message at ${message.timestamp}`}
      className={cn('flex gap-3', isUser ? 'justify-end' : 'justify-start')}
    >
      {!isUser && (
        <div
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] text-editorial-blue backdrop-blur-sm"
          aria-hidden="true"
        >
          <Bot className="h-4 w-4 text-coral" />
        </div>
      )}

      <div
        className={cn(
          'max-w-[85%] rounded-[12px] border px-4 py-3 backdrop-blur-sm sm:max-w-[78%]',
          isUser
            ? 'border-white/15 bg-[var(--bx-glass-sidebar)] text-[#FFFFFF] shadow-[0_6px_18px_rgba(12,24,44,0.16)]'
            : 'border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] text-[var(--bx-black)] shadow-[var(--bx-shadow-glass)]',
        )}
      >
        <div
          className={cn(
            'mb-1.5 flex items-center justify-between gap-4 text-[11px]',
            isUser ? 'text-[#c5cedb]' : 'text-[var(--bx-muted)]',
          )}
        >
          <span className="font-semibold uppercase tracking-wide">
            {isUser ? 'You' : 'AI Bridge X Assistant'}
          </span>
          <span className="font-mono">{message.timestamp}</span>
        </div>

        {/* Strict text-only rendering prevents any unsafe HTML/XSS from LLM outputs */}
        <p
          className={cn(
            'whitespace-pre-wrap break-words text-sm leading-relaxed',
            isUser ? 'text-[#FFFFFF]' : 'text-[var(--bx-black)]',
          )}
        >
          {message.content}
        </p>

        {!isUser && (
          <div className="mt-2.5 flex items-center justify-end border-t border-[var(--bx-glass-divider)] pt-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copy assistant response"
              className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[11px] font-medium text-editorial-blue transition-colors hover:bg-[var(--bx-glass-hover)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Response</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {isUser && (
        <div
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-white/15 bg-[var(--bx-glass-sidebar)] text-[#FFFFFF] backdrop-blur-sm"
          aria-hidden="true"
        >
          <User className="h-4 w-4 text-[#FFFFFF]" />
        </div>
      )}
    </motion.article>
  )
}
