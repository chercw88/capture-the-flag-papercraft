extends Node

var muted: bool = false
var _sfx: Dictionary = {}
var _sfx_pool: Array[AudioStreamPlayer] = []
var _bgm_player: AudioStreamPlayer
var _pool_idx: int = 0


func _ready() -> void:
	var names := [
		"shoot", "splat", "dash", "ko",
		"flag_pickup", "flag_return", "capture", "ui_click"
	]
	for n in names:
		var path := "res://assets/audio/sfx_%s.wav" % n
		if ResourceLoader.exists(path):
			_sfx[n] = load(path)

	for i in range(12):
		var p := AudioStreamPlayer.new()
		p.bus = "Master"
		add_child(p)
		_sfx_pool.append(p)

	_bgm_player = AudioStreamPlayer.new()
	_bgm_player.volume_db = -14.0
	var bgm_path := "res://assets/audio/bgm_craft_loop.wav"
	if ResourceLoader.exists(bgm_path):
		var stream := load(bgm_path)
		if stream is AudioStreamWAV:
			stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
			stream.loop_begin = 0
			stream.loop_end = int(stream.get_length() * stream.mix_rate)
		_bgm_player.stream = stream
	add_child(_bgm_player)


func start_bgm() -> void:
	if muted or _bgm_player.stream == null:
		return
	if not _bgm_player.playing:
		_bgm_player.play()


func stop_bgm() -> void:
	if _bgm_player.playing:
		_bgm_player.stop()


func toggle_mute() -> bool:
	muted = not muted
	AudioServer.set_bus_mute(0, muted)
	if not muted and GameState.phase == GameState.MatchPhase.PLAYING:
		start_bgm()
	return muted


func play_sfx(name: String, volume_db: float = -6.0, pitch_jitter: float = 0.08) -> void:
	if muted or not _sfx.has(name):
		return
	var player := _sfx_pool[_pool_idx]
	_pool_idx = (_pool_idx + 1) % _sfx_pool.size()
	player.stream = _sfx[name]
	player.volume_db = volume_db
	player.pitch_scale = randf_range(1.0 - pitch_jitter, 1.0 + pitch_jitter)
	player.play()
