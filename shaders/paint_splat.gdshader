shader_type spatial;
render_mode cull_disabled, depth_draw_opaque, diffuse_burley, specular_schlick_ggx;

uniform vec4 paint_color : source_color = vec4(0.96, 0.30, 0.26, 1.0);
uniform sampler2D splat_tex : source_color, filter_linear_mipmap, repeat_disable;
uniform float opacity = 0.95;

void fragment() {
	vec4 s = texture(splat_tex, UV);
	if (s.a < 0.26) {
		discard;
	}
	// Sample subtle alpha gradient for dimensional raised paint-bead edge normal & wet specular glint!
	float eps = 0.014;
	float ax_p = texture(splat_tex, UV + vec2(eps, 0.0)).a;
	float ax_m = texture(splat_tex, UV - vec2(eps, 0.0)).a;
	float ay_p = texture(splat_tex, UV + vec2(0.0, eps)).a;
	float ay_m = texture(splat_tex, UV - vec2(0.0, eps)).a;
	vec2 grad = vec2(ax_m - ax_p, ay_m - ay_p);

	// Outer thickened paint meniscus rim (darker) + inner raised wet highlight ridge
	float edge_ring = smoothstep(0.26, 0.48, s.a) * (1.0 - smoothstep(0.56, 0.86, s.a));
	float inner_ridge = smoothstep(0.52, 0.78, s.a) * (1.0 - smoothstep(0.84, 0.98, s.a));
	float slope_glint = clamp(dot(normalize(vec3(grad * 3.2, 0.65)), normalize(vec3(0.45, -0.55, 0.70))), 0.0, 1.0);
	float wet_spec_bead = pow(slope_glint, 7.0) * (0.35 + 0.65 * inner_ridge);

	vec3 col = paint_color.rgb * (0.91 + 0.17 * s.r);
	col *= (1.0 - edge_ring * 0.24);
	col = mix(col, vec3(1.0, 0.99, 0.96), clamp(wet_spec_bead * 0.48, 0.0, 0.42));

	ALBEDO = col;
	ROUGHNESS = 0.09;
	METALLIC = 0.05;
	SPECULAR = 0.92;
	NORMAL_MAP = vec3(clamp(grad.x * 0.42 + 0.5, 0.0, 1.0), clamp(grad.y * 0.42 + 0.5, 0.0, 1.0), 0.92);
	NORMAL_MAP_DEPTH = 0.75;
	ALPHA = clamp(s.a * opacity, 0.0, 1.0);
}
