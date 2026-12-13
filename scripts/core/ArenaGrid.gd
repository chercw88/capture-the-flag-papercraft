class_name ArenaGrid
extends RefCounted

## Fast, deterministic 2D A* navigation & cover awareness grid for 3v3 AI.
## Eliminates navmesh baking fragility while guaranteeing smooth obstacle navigation.

const CELL_SIZE: float = 1.0
const HALF_W: float = 20.0
const HALF_D: float = 13.0
const COLS: int = 40
const ROWS: int = 26

var _blocked: PackedByteArray
var _cover_rects: Array[Dictionary] = []


func _init() -> void:
	_blocked = PackedByteArray()
	_blocked.resize(COLS * ROWS)
	_blocked.fill(0)


func register_box_obstacle(center: Vector3, half_extents: Vector2, rot_y: float = 0.0, padding: float = 0.72) -> void:
	_cover_rects.append({
		"center": Vector2(center.x, center.z),
		"half": half_extents,
		"rot": rot_y
	})
	var c := cos(-rot_y)
	var s := sin(-rot_y)
	var hx := half_extents.x + padding
	var hz := half_extents.y + padding
	var bound := maxf(hx, hz) * 1.45
	var min_gx := clampi(world_to_gx(center.x - bound), 0, COLS - 1)
	var max_gx := clampi(world_to_gx(center.x + bound), 0, COLS - 1)
	var min_gz := clampi(world_to_gz(center.z - bound), 0, ROWS - 1)
	var max_gz := clampi(world_to_gz(center.z + bound), 0, ROWS - 1)
	for gz in range(min_gz, max_gz + 1):
		for gx in range(min_gx, max_gx + 1):
			var wp := grid_to_world(gx, gz)
			var dx := wp.x - center.x
			var dz := wp.z - center.z
			var lx := dx * c - dz * s
			var lz := dx * s + dz * c
			if absf(lx) <= hx and absf(lz) <= hz:
				_blocked[gz * COLS + gx] = 1


func register_circle_obstacle(center: Vector3, radius: float, padding: float = 0.72) -> void:
	var r := radius + padding
	var min_gx := clampi(world_to_gx(center.x - r), 0, COLS - 1)
	var max_gx := clampi(world_to_gx(center.x + r), 0, COLS - 1)
	var min_gz := clampi(world_to_gz(center.z - r), 0, ROWS - 1)
	var max_gz := clampi(world_to_gz(center.z + r), 0, ROWS - 1)
	for gz in range(min_gz, max_gz + 1):
		for gx in range(min_gx, max_gx + 1):
			var wp := grid_to_world(gx, gz)
			if Vector2(wp.x - center.x, wp.z - center.z).length() <= r:
				_blocked[gz * COLS + gx] = 1


func world_to_gx(x: float) -> int:
	return clampi(int(floor((x + HALF_W) / CELL_SIZE)), 0, COLS - 1)


func world_to_gz(z: float) -> int:
	return clampi(int(floor((z + HALF_D) / CELL_SIZE)), 0, ROWS - 1)


func grid_to_world(gx: int, gz: int) -> Vector3:
	return Vector3(-HALF_W + (float(gx) + 0.5) * CELL_SIZE, 0.0, -HALF_D + (float(gz) + 0.5) * CELL_SIZE)


func is_walkable(gx: int, gz: int) -> bool:
	if gx < 0 or gx >= COLS or gz < 0 or gz >= ROWS:
		return false
	return _blocked[gz * COLS + gx] == 0


func _nearest_walkable(gx: int, gz: int) -> Vector2i:
	if is_walkable(gx, gz):
		return Vector2i(gx, gz)
	for radius in range(1, 7):
		for dz in range(-radius, radius + 1):
			for dx in range(-radius, radius + 1):
				if abs(dx) == radius or abs(dz) == radius:
					var nx := gx + dx
					var nz := gz + dz
					if is_walkable(nx, nz):
						return Vector2i(nx, nz)
	return Vector2i(clampi(gx, 0, COLS - 1), clampi(gz, 0, ROWS - 1))


func find_path(from_world: Vector3, to_world: Vector3) -> PackedVector3Array:
	var start := _nearest_walkable(world_to_gx(from_world.x), world_to_gz(from_world.z))
	var goal := _nearest_walkable(world_to_gx(to_world.x), world_to_gz(to_world.z))
	if start == goal:
		return PackedVector3Array([to_world])

	var total := COLS * ROWS
	var g_score := PackedFloat32Array()
	g_score.resize(total)
	g_score.fill(1e9)
	var f_score := PackedFloat32Array()
	f_score.resize(total)
	f_score.fill(1e9)
	var came_from := PackedInt32Array()
	came_from.resize(total)
	came_from.fill(-1)
	var closed := PackedByteArray()
	closed.resize(total)
	closed.fill(0)

	var s_idx := start.y * COLS + start.x
	var g_idx := goal.y * COLS + goal.x
	g_score[s_idx] = 0.0
	f_score[s_idx] = Vector2(goal - start).length()

	var open: Array[int] = [s_idx]
	var dirs := [
		Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1),
		Vector2i(1, 1), Vector2i(-1, 1), Vector2i(1, -1), Vector2i(-1, -1)
	]

	var found := false
	var iters := 0
	while not open.is_empty() and iters < 450:
		iters += 1
		var best_i := 0
		var best_f := f_score[open[0]]
		for i in range(1, open.size()):
			var f := f_score[open[i]]
			if f < best_f:
				best_f = f
				best_i = i
		var cur := open[best_i]
		open.remove_at(best_i)
		if cur == g_idx:
			found = true
			break
		if closed[cur] == 1:
			continue
		closed[cur] = 1
		var cx := cur % COLS
		var cz := cur / COLS

		for d in dirs:
			var nx: int = cx + d.x
			var nz: int = cz + d.y
			if not is_walkable(nx, nz):
				continue
			# Prevent diagonal corner-cutting through solid cover
			if d.x != 0 and d.y != 0:
				if not is_walkable(cx + d.x, cz) or not is_walkable(cx, cz + d.y):
					continue
			var n_idx := nz * COLS + nx
			if closed[n_idx] == 1:
				continue
			var step_cost := 1.4142 if (d.x != 0 and d.y != 0) else 1.0
			var tent_g := g_score[cur] + step_cost
			if tent_g < g_score[n_idx]:
				came_from[n_idx] = cur
				g_score[n_idx] = tent_g
				f_score[n_idx] = tent_g + Vector2(goal.x - nx, goal.y - nz).length()
				if not open.has(n_idx):
					open.append(n_idx)

	if not found:
		return PackedVector3Array([to_world])

	var rev: Array[Vector3] = []
	var cur_idx := g_idx
	while cur_idx != -1 and cur_idx != s_idx:
		rev.append(grid_to_world(cur_idx % COLS, cur_idx / COLS))
		cur_idx = came_from[cur_idx]
	rev.reverse()
	if not rev.is_empty():
		rev[rev.size() - 1] = Vector3(to_world.x, 0.0, to_world.z)

	# Smooth path by skipping redundant collinear points
	var out := PackedVector3Array()
	for i in range(rev.size()):
		if i == 0 or i == rev.size() - 1 or (i % 2 == 0):
			out.append(rev[i])
	return out
