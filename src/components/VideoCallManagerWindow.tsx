import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  LockOpen,
  Mic,
  MicOff,
  PhoneCall,
  Plus,
  RefreshCw,
  Trash2,
  Video,
  VideoOff,
} from 'lucide-react';
import { BroadcastInput } from '../types/broadcast';
import {
  buildCallInviteUrl,
  CALL_RETURN_BANDWIDTH_OPTIONS,
  generateCallPassword,
  parseCallTargetUrl,
} from '../engine/videoCallEngine';
import { FloatingStudioWindow } from './FloatingStudioWindow';

export interface CallReturnFeedSettings {
  videoSource: string;
  videoBandwidth: string;
  audioSource: string;
}

export interface CallMasterControls {
  allowNewGuests: boolean;
  defaultPasswordProtected: boolean;
  lockReturnFeedToMaster: boolean;
  muteAllReturnAudio: boolean;
}

export interface VideoCallManagerPanelProps {
  inputs: BroadcastInput[];
  onAddVideoCall: (name: string, options?: { passwordEnabled?: boolean; password?: string }) => void;
  onConnectToCall: (payload: { name: string; targetUrl: string; password?: string }) => void;
  onUpdateCallPassword: (inputId: string, enabled: boolean, password?: string) => void;
  onRenameCall: (inputId: string, nextName: string) => void;
  onCopyCallInvite: (inputId: string) => void;
  onReconnectCallGuest: (inputId: string) => void;
  onDeleteCallLink: (inputId: string) => void;
  onCopyAllLinks: () => void;
  onToggleReturnFeed: (inputId: string) => void;
  returnFeedSettings?: CallReturnFeedSettings;
  onUpdateReturnFeedSettings?: (patch: Partial<CallReturnFeedSettings>) => void;
  masterControls?: CallMasterControls;
  onUpdateMasterControls?: (patch: Partial<CallMasterControls>) => void;
  onReconnectAllGuests?: () => void;
  onDisconnectAllGuests?: () => void;
  embedded?: boolean;
  layoutVariant?: 'settings' | 'add-input';
  onOpenMasterSettings?: () => void;
  onPopOut?: () => void;
}

export const VideoCallManagerPanel: React.FC<VideoCallManagerPanelProps> = ({
  inputs,
  onAddVideoCall,
  onConnectToCall,
  onUpdateCallPassword,
  onRenameCall,
  onCopyCallInvite,
  onReconnectCallGuest,
  onDeleteCallLink,
  onCopyAllLinks,
  onToggleReturnFeed,
  returnFeedSettings = {
    videoSource: 'output-1',
    videoBandwidth: '720p-1200',
    audioSource: 'master',
  },
  onUpdateReturnFeedSettings,
  masterControls = {
    allowNewGuests: true,
    defaultPasswordProtected: false,
    lockReturnFeedToMaster: false,
    muteAllReturnAudio: false,
  },
  onUpdateMasterControls,
  onReconnectAllGuests,
  onDisconnectAllGuests,
  embedded = false,
  layoutVariant = 'settings',
  onOpenMasterSettings,
  onPopOut,
}) => {
  const isAddInputVariant = layoutVariant === 'add-input';
  const [activeTopTab, setActiveTopTab] = useState<'host' | 'remote'>('host');
  const [newCallName, setNewCallName] = useState('');
  const [protectWithPassword, setProtectWithPassword] = useState(
    Boolean(masterControls.defaultPasswordProtected)
  );
  const [draftPassword, setDraftPassword] = useState(() => generateCallPassword());
  const [copiedDraftPass, setCopiedDraftPass] = useState(false);

  const [showConnectForm, setShowConnectForm] = useState(false);
  const [connectName, setConnectName] = useState('');
  const [connectUrl, setConnectUrl] = useState('');
  const [connectPassword, setConnectPassword] = useState('');
  const [connectError, setConnectError] = useState('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedPassId, setCopiedPassId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const callInputs = inputs.filter((inp) => inp.type === 'videocall');
  const liveCount = callInputs.filter((c) => c.callState === 'live').length;
  const nonCallInputs = inputs.filter(
    (inp) => inp.type !== 'videocall' && !inp.id.startsWith('inp-blank-')
  );

  const handleCreate = () => {
    const fallbackName = `Guest ${callInputs.length + 1}`;
    const label = newCallName.trim() || fallbackName;
    const cleanedPassword = protectWithPassword
      ? draftPassword.trim() || generateCallPassword()
      : undefined;
    onAddVideoCall(label, {
      passwordEnabled: protectWithPassword,
      password: cleanedPassword,
    });
    setNewCallName('');
    if (protectWithPassword) {
      setDraftPassword(generateCallPassword());
    }
  };

  const handleConnectSubmit = () => {
    const parsed = parseCallTargetUrl(connectUrl);
    if (!parsed) {
      setConnectError('Enter a valid Switchboard call link (https://.../call/sw-...) or room code.');
      return;
    }
    setConnectError('');
    const label = connectName.trim() || `Remote Call (${parsed.roomId.slice(0, 10)})`;
    onConnectToCall({
      name: label,
      targetUrl: connectUrl.trim(),
      password: connectPassword.trim() || parsed.password || undefined,
    });
    setConnectName('');
    setConnectUrl('');
    setConnectPassword('');
    setShowConnectForm(false);
  };

  const handleCopyOne = (inp: BroadcastInput) => {
    onCopyCallInvite(inp.id);
    setCopiedId(inp.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === inp.id ? null : prev));
    }, 1600);
  };

  const handleCopyPassword = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).then(
      () => {
        if (id === '__draft__') {
          setCopiedDraftPass(true);
          window.setTimeout(() => setCopiedDraftPass(false), 1600);
        } else {
          setCopiedPassId(id);
          window.setTimeout(() => {
            setCopiedPassId((prev) => (prev === id ? null : prev));
          }, 1600);
        }
      },
      () => {}
    );
  };

  const handleCopyAll = () => {
    onCopyAllLinks();
    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 1600);
  };

  const selectClass =
    'w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-studio-pri';

  return (
    <div
      className={
        embedded
          ? 'flex flex-col rounded-lg border border-white/10 bg-studio-bg overflow-hidden text-zinc-100'
          : 'flex flex-col h-full bg-studio-card text-zinc-100'
      }
    >
      {/* Top Tabs bar for Add Input variant */}
      {isAddInputVariant && (
        <div className="shrink-0 px-3 pt-2.5 pb-2 bg-studio-elev border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-950 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setActiveTopTab('host');
                setConnectError('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeTopTab === 'host'
                  ? 'bg-studio-sec/90 text-white border border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Add Video Call</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTopTab('remote');
                setConnectError('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeTopTab === 'remote'
                  ? 'bg-emerald-700/85 text-white border border-emerald-400/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Connect to Call</span>
            </button>
          </div>
          <div className="flex items-center gap-2 text-[10.5px]">
            {!masterControls.allowNewGuests && (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 font-semibold">
                New guests paused
              </span>
            )}
            {onOpenMasterSettings && (
              <button
                type="button"
                onClick={onOpenMasterSettings}
                className="text-studio-pri-hi hover:text-white underline whitespace-nowrap"
              >
                Master Settings
              </button>
            )}
          </div>
        </div>
      )}

      {/* Header Bar (embedded inside Settings) */}
      {embedded && !isAddInputVariant && (
        <div className="shrink-0 px-3.5 py-2.5 bg-studio-elev border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-studio-pri-hi" />
            <div>
              <div className="text-xs font-semibold text-white">Video Calls</div>
              <div className="text-[10.5px] text-zinc-400">
                {callInputs.length} call{callInputs.length === 1 ? '' : 's'}
                {liveCount > 0 ? ` · ${liveCount} live` : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {callInputs.some((c) => c.callMode !== 'remote') && (
              <button
                type="button"
                onClick={handleCopyAll}
                title="Copy all active guest invite links"
                className="px-2.5 py-1 rounded-md border bg-studio-sec/80 hover:bg-studio-sec-hover text-white border-studio-pri/50 text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {copiedAll ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-300" />
                    <span>Copied All</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy All Links</span>
                  </>
                )}
              </button>
            )}
            {onPopOut && (
              <button
                type="button"
                onClick={onPopOut}
                title="Open Video Calls in a floating window"
                className="px-2.5 py-1 rounded-md border bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border-white/12 text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Pop Out</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Master Controls Bar (Settings is Master over Add Input -> Video Call) */}
      {embedded && (
        <div className="shrink-0 px-3.5 py-2.5 bg-studio-sec/15 border-b border-studio-pri/30 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-studio-pri-hi uppercase tracking-wide">
              Master Call Controls (Overrides Add Input)
            </span>
            <div className="flex items-center gap-1.5">
              {onReconnectAllGuests && callInputs.length > 0 && (
                <button
                  type="button"
                  onClick={onReconnectAllGuests}
                  className="px-2 py-1 text-[10.5px] font-medium rounded border bg-zinc-900 hover:bg-studio-sec/80 text-zinc-200 hover:text-white border-white/15 flex items-center gap-1 transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reconnect All</span>
                </button>
              )}
              {onDisconnectAllGuests && callInputs.length > 0 && (
                <button
                  type="button"
                  onClick={onDisconnectAllGuests}
                  className="px-2 py-1 text-[10.5px] font-medium rounded border bg-rose-950/70 hover:bg-rose-600 text-rose-200 hover:text-white border-rose-500/40 flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Disconnect All</span>
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <label className="flex items-center gap-1.5 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={masterControls.allowNewGuests}
                onChange={(e) => onUpdateMasterControls?.({ allowNewGuests: e.target.checked })}
                className="w-3.5 h-3.5 accent-studio-pri rounded cursor-pointer"
              />
              <span>Allow New Guests</span>
            </label>
            <label className="flex items-center gap-1.5 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={masterControls.defaultPasswordProtected}
                onChange={(e) => {
                  const next = e.target.checked;
                  onUpdateMasterControls?.({ defaultPasswordProtected: next });
                  setProtectWithPassword(next);
                }}
                className="w-3.5 h-3.5 accent-studio-pri rounded cursor-pointer"
              />
              <span>Default Password Lock</span>
            </label>
            <label className="flex items-center gap-1.5 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={masterControls.lockReturnFeedToMaster}
                onChange={(e) =>
                  onUpdateMasterControls?.({ lockReturnFeedToMaster: e.target.checked })
                }
                className="w-3.5 h-3.5 accent-studio-pri rounded cursor-pointer"
              />
              <span>Lock Return Feed</span>
            </label>
            <label className="flex items-center gap-1.5 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={masterControls.muteAllReturnAudio}
                onChange={(e) =>
                  onUpdateMasterControls?.({ muteAllReturnAudio: e.target.checked })
                }
                className="w-3.5 h-3.5 accent-studio-pri rounded cursor-pointer"
              />
              <span>Mute Return Audio</span>
            </label>
          </div>
        </div>
      )}

      {/* Create New Video Call + Connect to Call + Password Option */}
      <div className="shrink-0 p-3 bg-studio-elev/90 border-b border-white/[0.08] space-y-2.5">
        {(!isAddInputVariant || activeTopTab === 'host') && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newCallName}
                onChange={(e) => setNewCallName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreate();
                  }
                }}
                placeholder={`Call name (e.g. Guest ${callInputs.length + 1}, Pastor James, Co-Host)`}
                className="flex-1 min-w-[200px] px-4 py-2 text-xs bg-black border border-white/15 rounded-full text-white placeholder:text-zinc-400 focus:outline-none focus:border-sky-400/75 transition-colors"
              />
              <button
                type="button"
                onClick={handleCreate}
                className="px-4 py-2 text-xs font-semibold rounded-full border border-sky-400/75 bg-[#0b1f30] hover:bg-[#102d45] text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Video Call</span>
              </button>
              {!isAddInputVariant && (
                <button
                  type="button"
                  onClick={() => {
                    setShowConnectForm((v) => !v);
                    setConnectError('');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showConnectForm
                      ? 'bg-emerald-700/85 text-white border-emerald-400/60'
                      : 'bg-zinc-900 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/15 hover:border-studio-pri/50'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Connect to Call</span>
                </button>
              )}
            </div>

            {/* Open vs Password Protection Checkbox */}
            <div className="flex flex-wrap items-center gap-2.5 px-2.5 py-2 rounded-md bg-zinc-950/75 border border-white/[0.08]">
              <label className="flex items-center gap-2 text-[11px] font-medium text-zinc-200 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={protectWithPassword}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setProtectWithPassword(checked);
                    if (checked && !draftPassword.trim()) {
                      setDraftPassword(generateCallPassword());
                    }
                  }}
                  className="w-3.5 h-3.5 accent-studio-pri rounded cursor-pointer"
                />
                {protectWithPassword ? (
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <LockOpen className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>
                  {protectWithPassword
                    ? 'Password Protected (embedded in link for one-click join)'
                    : 'Open Call (check to generate a connection password)'}
                </span>
              </label>

              {protectWithPassword && (
                <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
                  <input
                    type="text"
                    maxLength={64}
                    value={draftPassword}
                    onChange={(e) => setDraftPassword(e.target.value)}
                    aria-label="Generated call password"
                    placeholder="Call password"
                    className="flex-1 min-w-[110px] px-2 py-1 text-[11px] font-mono-tabular bg-studio-bg border border-amber-500/40 rounded text-amber-100 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => setDraftPassword(generateCallPassword())}
                    title="Generate a new random password"
                    className="px-2 py-1 text-[10.5px] rounded border bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/15 flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Generate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyPassword(draftPassword.trim(), '__draft__')}
                    title="Copy password"
                    className="px-2 py-1 text-[10.5px] rounded border bg-studio-sec/80 hover:bg-studio-sec-hover text-white border-studio-pri/50 flex items-center gap-1 shrink-0 transition-colors"
                  >
                    {copiedDraftPass ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-300" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* Connect to Another Switchboard Call Form */}
        {((isAddInputVariant && activeTopTab === 'remote') || (!isAddInputVariant && showConnectForm)) && (
          <div className="p-3 rounded-md bg-emerald-950/20 border border-emerald-500/35 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                <span>Connect to Remote Switchboard Call</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowConnectForm(false);
                  setConnectError('');
                }}
                className="text-[10.5px] text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] text-zinc-300 mb-1">
                  Slot Name (optional)
                </label>
                <input
                  type="text"
                  value={connectName}
                  onChange={(e) => setConnectName(e.target.value)}
                  placeholder="e.g. Studio B / Remote Desk"
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/15 rounded text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-zinc-300 mb-1">
                  Password (if protected)
                </label>
                <input
                  type="password"
                  maxLength={64}
                  value={connectPassword}
                  onChange={(e) => setConnectPassword(e.target.value)}
                  placeholder="Leave blank if open call"
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/15 rounded text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10.5px] text-zinc-300 mb-1">
                Switchboard Invite Link or Room Code
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={connectUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setConnectUrl(val);
                    if (connectError) setConnectError('');
                    const parsed = parseCallTargetUrl(val);
                    if (parsed?.password) {
                      setConnectPassword(parsed.password);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConnectSubmit();
                    }
                  }}
                  placeholder="https://.../call/sw-xxxxxxxxxx or sw-xxxxxxxxxx"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-tabular bg-zinc-950 border border-white/15 rounded text-white focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  onClick={handleConnectSubmit}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded border bg-emerald-600/90 hover:bg-emerald-500 text-white border-emerald-400/70 shrink-0 transition-colors"
                >
                  Connect
                </button>
              </div>
              {connectError && (
                <p className="mt-1 text-[10.5px] text-rose-300">{connectError}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Video Call Links List */}
      <div
        className={
          embedded
            ? 'p-3 space-y-2 max-h-[270px] overflow-y-auto studio-scroll'
            : 'flex-1 min-h-0 overflow-y-auto studio-scroll p-3 space-y-2'
        }
      >
        {callInputs.length === 0 ? (
          <div className="min-h-[150px] flex flex-col items-center justify-center text-center px-6 py-5 gap-2 bg-studio-bg border border-white/[0.07] rounded-lg">
            <PhoneCall className="w-7 h-7 text-studio-pri-hi/80" />
            <div className="text-sm font-semibold text-white">No video call links yet</div>
            <p className="text-xs text-zinc-400 max-w-md">
              Enter a name above and click <strong className="text-zinc-200">Add Video Call</strong> to generate a guest invite link (open or password-protected), or click <strong className="text-zinc-200">Connect to Call</strong> to join another Switchboard room.
            </p>
          </div>
        ) : (
          callInputs.map((inp) => {
            const isRemote = inp.callMode === 'remote';
            const roomId = inp.callRoomId || '';
            const isPassEnabled = Boolean(inp.callPasswordEnabled);
            const passValue = inp.callPassword || '';
            const inviteUrl = isRemote
              ? inp.callRemoteUrl || roomId
              : roomId
              ? buildCallInviteUrl(roomId, isPassEnabled ? passValue : null)
              : '';
            const state = inp.callState || 'waiting';
            const isLive = state === 'live';
            const isConnecting = state === 'connecting';
            const isError = state === 'error';
            const isCopied = copiedId === inp.id;

            return (
              <div
                key={inp.id}
                className={`p-2.5 rounded-lg border transition-colors space-y-2 ${
                  isLive
                    ? 'bg-emerald-950/25 border-emerald-500/45'
                    : isConnecting
                    ? 'bg-amber-950/20 border-amber-500/40'
                    : isError
                    ? 'bg-rose-950/20 border-rose-500/40'
                    : 'bg-studio-bg border-white/[0.09]'
                }`}
              >
                {/* Top row: slot #, editable call name, mode badge, status badge, guest mic/cam, return feed */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular rounded bg-zinc-900 border border-white/10 text-studio-pri-hi shrink-0">
                    #{String(inp.number).padStart(2, '0')}
                  </span>

                  {isRemote && (
                    <span className="px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border bg-emerald-950/70 border-emerald-500/40 text-emerald-300 shrink-0">
                      REMOTE
                    </span>
                  )}

                  <input
                    type="text"
                    value={inp.name}
                    onChange={(e) => onRenameCall(inp.id, e.target.value)}
                    aria-label={`Call name for slot ${inp.number}`}
                    placeholder="Call name"
                    className="flex-1 min-w-[140px] px-2 py-1 text-xs font-medium bg-zinc-950/90 border border-white/12 rounded text-white focus:outline-none focus:border-studio-pri"
                  />

                  <span
                    className={`px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border shrink-0 ${
                      isLive
                        ? 'bg-emerald-600/90 border-emerald-400/70 text-white'
                        : isConnecting
                        ? 'bg-amber-600/90 border-amber-400/70 text-white animate-pulse'
                        : isError
                        ? 'bg-rose-700/90 border-rose-400/70 text-white'
                        : 'bg-zinc-900 border-white/12 text-zinc-400'
                    }`}
                  >
                    {isLive
                      ? `LIVE${inp.callGuestName ? ` · ${inp.callGuestName}` : ''}`
                      : isConnecting
                      ? `JOINING${inp.callGuestName ? ` · ${inp.callGuestName}` : ''}`
                      : isError
                      ? 'ERROR'
                      : 'WAITING'}
                  </span>

                  {(isLive || isConnecting) && !isRemote && (
                    <div className="flex items-center gap-1 shrink-0">
                      {inp.callGuestMicOn === false ? (
                        <MicOff className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      {inp.callGuestCamOn === false ? (
                        <VideoOff className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Video className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                    </div>
                  )}

                  <label
                    className={`flex items-center gap-1 text-[10.5px] shrink-0 ml-auto ${
                      masterControls.lockReturnFeedToMaster
                        ? 'text-zinc-500 cursor-not-allowed'
                        : 'text-zinc-400 cursor-pointer'
                    }`}
                    title={
                      masterControls.lockReturnFeedToMaster
                        ? 'Locked by Settings Master Call Controls'
                        : 'Send return feed to this guest'
                    }
                  >
                    <input
                      type="checkbox"
                      disabled={masterControls.lockReturnFeedToMaster}
                      checked={
                        masterControls.lockReturnFeedToMaster
                          ? returnFeedSettings.videoSource !== 'none'
                          : inp.callReturnFeed !== false
                      }
                      onChange={() => onToggleReturnFeed(inp.id)}
                      className="accent-studio-pri w-3 h-3"
                    />
                    <span>
                      {masterControls.lockReturnFeedToMaster ? 'Return (Master)' : 'Return feed'}
                    </span>
                  </label>
                </div>

                {/* Middle row: Invite Link + Copy + Open + Reconnect + Delete */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl || 'No active link'}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label={`Invite link for ${inp.name}`}
                    className="flex-1 min-w-0 px-2.5 py-1 text-[11px] font-mono-tabular bg-zinc-950 border border-white/12 rounded text-zinc-200"
                  />

                  {inviteUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopyOne(inp)}
                        title={isRemote ? `Copy remote call target` : `Copy invite link for ${inp.name}`}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded border bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/50 flex items-center gap-1 shrink-0 transition-colors"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-300" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {!isRemote && (
                        <a
                          href={inviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open guest page for ${inp.name}`}
                          className="p-1.5 rounded border bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border-white/12 shrink-0 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => onReconnectCallGuest(inp.id)}
                        title={isRemote ? 'Reconnect to remote Switchboard call' : 'Reconnect guest on this same link'}
                        aria-label={`Reconnect ${inp.name}`}
                        className="p-1.5 rounded border bg-zinc-900 hover:bg-studio-sec/80 text-zinc-300 hover:text-white border-white/12 shrink-0 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteCallLink(inp.id)}
                    title={
                      isRemote
                        ? 'Disconnect and remove remote call'
                        : 'Delete link permanently (disables reuse and removes slot)'
                    }
                    aria-label={`Delete link for ${inp.name}`}
                    className="px-2 py-1 text-[11px] font-medium rounded border bg-rose-950/75 hover:bg-rose-600 text-rose-200 hover:text-white border-rose-500/45 hover:border-rose-400 flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>

                {/* Bottom row: Per-call Open / Password protection control (hosted slots) */}
                {!isRemote && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10.5px]">
                    <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={isPassEnabled}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          const nextPass = enabled ? passValue || generateCallPassword() : '';
                          onUpdateCallPassword(inp.id, enabled, nextPass);
                        }}
                        className="w-3 h-3 accent-studio-pri rounded cursor-pointer"
                      />
                      {isPassEnabled ? (
                        <Lock className="w-3 h-3 text-amber-300" />
                      ) : (
                        <LockOpen className="w-3 h-3 text-emerald-400" />
                      )}
                      <span>{isPassEnabled ? 'Password required' : 'Open (no password)'}</span>
                    </label>
                    {isPassEnabled && (
                      <div className="flex items-center gap-1 flex-1 min-w-[180px]">
                        <input
                          type="text"
                          maxLength={64}
                          value={passValue}
                          onChange={(e) => onUpdateCallPassword(inp.id, true, e.target.value)}
                          aria-label={`Password for ${inp.name}`}
                          className="flex-1 min-w-[90px] px-2 py-0.5 text-[10.5px] font-mono-tabular bg-zinc-950 border border-amber-500/35 rounded text-amber-100 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateCallPassword(inp.id, true, generateCallPassword())
                          }
                          title="Regenerate call password"
                          className="p-1 rounded border bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border-white/12 transition-colors"
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyPassword(passValue, inp.id)}
                          title="Copy call password"
                          className="px-1.5 py-0.5 rounded border bg-zinc-900 hover:bg-studio-sec/80 text-zinc-200 hover:text-white border-white/12 flex items-center gap-1 transition-colors"
                        >
                          {copiedPassId === inp.id ? (
                            <Check className="w-2.5 h-2.5 text-emerald-300" />
                          ) : (
                            <Copy className="w-2.5 h-2.5" />
                          )}
                          <span>{copiedPassId === inp.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Return Feed (To Guest) — modeled on user reference layout */}
      <div className="shrink-0 px-3.5 py-3 bg-studio-elev/70 border-t border-white/[0.08] space-y-2.5">
        <div className="text-xs font-semibold text-white">Return Feed (To Guest)</div>
        <div className="max-w-md space-y-2 text-xs">
          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <label className="text-right text-zinc-300">Video Source</label>
            <select
              value={returnFeedSettings.videoSource}
              onChange={(e) => onUpdateReturnFeedSettings?.({ videoSource: e.target.value })}
              className={selectClass}
            >
              <option value="output-1">Output 1</option>
              <option value="output-2">Output 2</option>
              <option value="program">Program</option>
              <option value="preview">Preview</option>
              <option value="none">None</option>
              {nonCallInputs.map((inp) => (
                <option key={inp.id} value={`input:${inp.id}`}>
                  {inp.number}. {inp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <label className="text-right text-zinc-300">Video Bandwidth</label>
            <select
              value={returnFeedSettings.videoBandwidth}
              onChange={(e) => onUpdateReturnFeedSettings?.({ videoBandwidth: e.target.value })}
              className={selectClass}
            >
              {CALL_RETURN_BANDWIDTH_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <label className="text-right text-zinc-300">Audio Source</label>
            <select
              value={returnFeedSettings.audioSource}
              onChange={(e) => onUpdateReturnFeedSettings?.({ audioSource: e.target.value })}
              className={selectClass}
            >
              <option value="master">Master</option>
              <option value="bus-A">Bus A</option>
              <option value="bus-B">Bus B</option>
              <option value="bus-C">Bus C</option>
              <option value="bus-D">Bus D</option>
              <option value="none">None</option>
            </select>
          </div>
        </div>
      </div>

      {/* Footer note */}
      <div className="shrink-0 px-3 py-2 bg-studio-elev border-t border-white/[0.08] flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
        <span>
          Links stay reusable when guests refresh. Click <strong className="text-rose-300">Delete</strong> to permanently disable a link.
        </span>
        <span className="font-mono-tabular text-zinc-300 shrink-0">
          {callInputs.length} total · {liveCount} live
        </span>
      </div>
    </div>
  );
};

interface VideoCallManagerWindowProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  inputs: BroadcastInput[];
  onAddVideoCall: (name: string, options?: { passwordEnabled?: boolean; password?: string }) => void;
  onConnectToCall: (payload: { name: string; targetUrl: string; password?: string }) => void;
  onUpdateCallPassword: (inputId: string, enabled: boolean, password?: string) => void;
  onRenameCall: (inputId: string, nextName: string) => void;
  onCopyCallInvite: (inputId: string) => void;
  onReconnectCallGuest: (inputId: string) => void;
  onDeleteCallLink: (inputId: string) => void;
  onCopyAllLinks: () => void;
  onToggleReturnFeed: (inputId: string) => void;
  returnFeedSettings?: CallReturnFeedSettings;
  onUpdateReturnFeedSettings?: (patch: Partial<CallReturnFeedSettings>) => void;
  masterControls?: CallMasterControls;
  onUpdateMasterControls?: (patch: Partial<CallMasterControls>) => void;
  onReconnectAllGuests?: () => void;
  onDisconnectAllGuests?: () => void;
}

export const VideoCallManagerWindow: React.FC<VideoCallManagerWindowProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  inputs,
  onAddVideoCall,
  onConnectToCall,
  onUpdateCallPassword,
  onRenameCall,
  onCopyCallInvite,
  onReconnectCallGuest,
  onDeleteCallLink,
  onCopyAllLinks,
  onToggleReturnFeed,
  returnFeedSettings,
  onUpdateReturnFeedSettings,
  masterControls,
  onUpdateMasterControls,
  onReconnectAllGuests,
  onDisconnectAllGuests,
}) => {
  const [copiedAll, setCopiedAll] = useState(false);
  const callInputs = inputs.filter((inp) => inp.type === 'videocall');
  const liveCount = callInputs.filter((c) => c.callState === 'live').length;

  const handleCopyAll = () => {
    onCopyAllLinks();
    setCopiedAll(true);
    window.setTimeout(() => setCopiedAll(false), 1600);
  };

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={onMinimize}
      onClose={onClose}
      onFocus={onFocus}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Video Calls"
      subtitle={`${callInputs.length} call${callInputs.length === 1 ? '' : 's'}${
        liveCount > 0 ? ` · ${liveCount} live` : ''
      }`}
      icon={<PhoneCall className="w-4 h-4 text-studio-pri-hi" />}
      initialWidth={780}
      initialHeight={580}
      minWidth={540}
      minHeight={420}
      headerRight={
        callInputs.some((c) => c.callMode !== 'remote') ? (
          <button
            type="button"
            onClick={handleCopyAll}
            title="Copy all active guest invite links"
            className="px-2.5 py-1 rounded-md border bg-studio-sec/80 hover:bg-studio-sec-hover text-white border-studio-pri/50 text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {copiedAll ? (
              <>
                <Check className="w-3 h-3 text-emerald-300" />
                <span>Copied All</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy All Links</span>
              </>
            )}
          </button>
        ) : undefined
      }
    >
      <VideoCallManagerPanel
        inputs={inputs}
        onAddVideoCall={onAddVideoCall}
        onConnectToCall={onConnectToCall}
        onUpdateCallPassword={onUpdateCallPassword}
        onRenameCall={onRenameCall}
        onCopyCallInvite={onCopyCallInvite}
        onReconnectCallGuest={onReconnectCallGuest}
        onDeleteCallLink={onDeleteCallLink}
        onCopyAllLinks={onCopyAllLinks}
        onToggleReturnFeed={onToggleReturnFeed}
        returnFeedSettings={returnFeedSettings}
        onUpdateReturnFeedSettings={onUpdateReturnFeedSettings}
        masterControls={masterControls}
        onUpdateMasterControls={onUpdateMasterControls}
        onReconnectAllGuests={onReconnectAllGuests}
        onDisconnectAllGuests={onDisconnectAllGuests}
      />
    </FloatingStudioWindow>
  );
};
