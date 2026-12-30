// Дизайн-проект через чат: менеджер загружает проект (PDF, листы), нейросеть задаёт уточняющие вопросы
// и собирает позиции; суммы считает сервер. Ответ нейросети приходит в фоне — опрашиваем проект, пока она «думает».
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { api } from '../../api.ts';
import type { DesignFile, DesignResponse } from '../../api.ts';
import { ErrorNote } from '../../components/Layout.tsx';
import { errText, time } from '../../format.ts';

const MAX = 30 * 1024 * 1024;
const QUICK = ['Разбери проект и задай вопросы', 'Всё по умолчанию, считай', 'Сделай бюджетный вариант: плёнка вместо шпона'];
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);

export function DesignChat({ designId, initial, onUpdate }: { designId: string; initial: DesignResponse['design']; onUpdate: (d: DesignResponse) => void }) {
  const [files, setFiles] = useState<DesignFile[] | null>(null);
  const [chat, setChat] = useState(initial.chat);
  const [status, setStatus] = useState(initial.aiStatus);
  const [aiError, setAiError] = useState(initial.aiError);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const cb = useRef(onUpdate);
  cb.current = onUpdate;

  useEffect(() => { api.designFiles(designId).then((r) => setFiles(r.files)).catch((x) => setErr(errText(x))); }, [designId]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [chat.length, status]);

  // пока нейросеть думает — раз в 3 секунды забираем проект
  useEffect(() => {
    if (status !== 'thinking') return;
    const t = setInterval(async () => {
      try {
        const d = await api.design(designId);
        setChat(d.design.chat); setStatus(d.design.aiStatus); setAiError(d.design.aiError);
        if (d.design.aiStatus !== 'thinking') cb.current(d);
      } catch { /* следующая попытка */ }
    }, 3000);
    return () => clearInterval(t);
  }, [status, designId]);

  const upload = async (list: FileList | File[]) => {
    setErr(null);
    for (const f of Array.from(list)) {
      if (f.size > MAX) { setErr(`«${f.name}» больше 30 МБ: сохраните PDF с меньшим разрешением или загрузите нужные листы.`); continue; }
      if (!/pdf|png|jpe?g|webp/i.test(f.type || f.name)) { setErr(`«${f.name}»: нужен PDF или картинка PNG, JPG, WebP.`); continue; }
      setUploading((n) => n + 1);
      try { const r = await api.uploadDesignFile(designId, f); setFiles((cur) => [...(cur ?? []), r.file]); }
      catch (x) { setErr(`«${f.name}»: ${errText(x)}`); }
      finally { setUploading((n) => n - 1); }
    }
  };
  const remove = async (f: DesignFile) => {
    if (!confirm(`Убрать файл «${f.name}»?`)) return;
    try { await api.deleteDesignFile(designId, f.id); setFiles((cur) => (cur ?? []).filter((x) => x.id !== f.id)); } catch (x) { setErr(errText(x)); }
  };
  const send = async (msg: string) => {
    const t = msg.trim();
    if (!t || busy || status === 'thinking') return;
    setBusy(true); setErr(null);
    try {
      const d = await api.designChat(designId, t);
      setChat(d.design.chat); setStatus(d.design.aiStatus); setAiError(d.design.aiError); setText('');
    } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); send(text); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); };

  const thinking = status === 'thinking';
  return (
    <div className="panel dp-chat">
      <div className={`dp-files${drag ? ' drag' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
        <div className="dp-files-head">
          <h2>Файлы проекта</h2>
          <button className={`btn${files?.length ? "" : " solid"}`} type="button" onClick={() => fileRef.current?.click()} disabled={uploading > 0}>{uploading ? 'Загружаем…' : 'Загрузить проект'}</button>
          <input ref={fileRef} type="file" hidden multiple accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ''; }} />
        </div>
        {files && !files.length && <p className="foot">Перетащите сюда PDF дизайн-проекта, листы ТЗ или фото (до 30 МБ каждый, вместе до 60 МБ). Лучше без персональных данных заказчика: нейросеть видит файлы целиком.</p>}
        {!!files?.length && (
          <ul className="dp-file-list">
            {files.map((f) => (
              <li key={f.id}>
                <a href={`/api/designs/${designId}/files/${f.id}`} target="_blank" rel="noopener noreferrer">{f.name}</a>
                <span className="sub">{size(f.size)}</span>
                <button className="x" type="button" aria-label={`Убрать ${f.name}`} onClick={() => remove(f)}>×</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="dp-msgs" aria-live="polite">
        {!chat.length && <p className="foot">Загрузите проект и нажмите «Разбери проект»: нейросеть изучит листы, задаст уточняющие вопросы по материалам и объёму, потом соберёт позиции. Цены считает портал по ставкам компании.</p>}
        {chat.map((m, i) => (
          <div key={i} className={`dp-msg ${m.role}`}>
            <div className="dp-msg-who">{m.role === 'user' ? (m.by || 'Менеджер') : 'Нейросеть'} · {time(m.at)}</div>
            <div className="dp-msg-text">{m.text}</div>
          </div>
        ))}
        {thinking && <div className="dp-msg assistant thinking"><div className="dp-msg-text">Изучаю проект и считаю… Обычно 1–3 минуты; страницу можно не держать открытой.</div></div>}
        {status === 'error' && <ErrorNote text={aiError || 'Нейросеть не ответила. Отправьте сообщение ещё раз.'} />}
        <div ref={endRef} />
      </div>

      {!initial.aiReady && <p className="note">Нейросеть пока не подключена на сервере (ключ AITUNNEL_API_KEY в Timeweb). Позиции можно заполнить вручную в блоке ниже.</p>}
      <form className="dp-send" onSubmit={submit}>
        <textarea className="in" rows={2} value={text} disabled={thinking || !initial.aiReady} placeholder="Ответьте на вопросы или напишите, что поправить: «фасады — эмаль», «стеллажи убрать в опции»"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(text); }} />
        <button className="btn solid" type="submit" disabled={busy || thinking || !text.trim() || !initial.aiReady}>Отправить</button>
      </form>
      <div className="dp-quick">
        {QUICK.map((q) => <button key={q} className="link" type="button" disabled={busy || thinking || !initial.aiReady} onClick={() => send(q)}>{q}</button>)}
      </div>
      <ErrorNote text={err} />
    </div>
  );
}
