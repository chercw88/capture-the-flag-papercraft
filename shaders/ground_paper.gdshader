shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D arena_albedo_tex : source_color, filter_linear_mipmap, repeat_disable;
uniform sampler2D paper_normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;
uniform float normal_tile = 18.0;
uniform float normal_depth = 0.55;

void fragment() {
	vec3 col = texture(arena_albedo_tex, UV).rgb;

	// Dual-scale cold-press cotton paper tooth (macro sheet weave + crisp fine fiber grain)
	vec2 tile_uv = UV * vec2(normal_tile * 1.48, normal_tile);
	vec3 n_coarse = texture(paper_normal_tex, tile_uv * 0.42).rgb;
	vec3 n_fine = texture(paper_normal_tex, tile_uv).rgb;
	vec3 blended_nrm = normalize(vec3(
		(n_coarse.rg - 0.5) * 0.45 + (n_fine.rg - 0.5) * 0.85,
		0.5
	)) * 0.5 + 0.5;

	// Subtle sunlit studio warmth across midfield fading gently toward diorama edges
	vec2 centered = (UV - vec2(0.5)) * 2.0;
	float radial = clamp(dot(centered, centered), 0.0, 1.4);
	col *= mix(vec3(1.01, 1.00, 0.98), vec3(0.95, 0.96, 0.99), radial * 0.35);

	ALBEDO = col;
	ROUGHNESS = 0.92;
	METALLIC = 0.0;
	SPECULAR = 0.20;
	NORMAL_MAP = blended_nrm;
	NORMAL_MAP_DEPTH = normal_depth;
}
