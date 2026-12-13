shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D arena_albedo_tex : source_color, filter_linear_mipmap, repeat_disable;
uniform sampler2D paper_normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;
uniform float normal_tile = 18.0;
uniform float normal_depth = 0.55;

void fragment() {
	vec3 col = texture(arena_albedo_tex, UV).rgb;
	ALBEDO = col;
	ROUGHNESS = 0.91;
	METALLIC = 0.0;
	SPECULAR = 0.22;
	NORMAL_MAP = texture(paper_normal_tex, UV * vec2(normal_tile * 1.5, normal_tile)).rgb;
	NORMAL_MAP_DEPTH = normal_depth;
}
