shader_type spatial;
render_mode cull_disabled, depth_draw_opaque, diffuse_burley, specular_schlick_ggx;

uniform vec4 paint_color : source_color = vec4(0.96, 0.30, 0.26, 1.0);
uniform sampler2D splat_tex : source_color, filter_linear_mipmap, repeat_disable;
uniform float opacity = 0.95;

void fragment() {
	vec4 s = texture(splat_tex, UV);
	if (s.a < 0.28) {
		discard;
	}
	// Wet, glossy acrylic paint contrasts richly against matte 0.90 cotton cardstock!
	float edge_ring = smoothstep(0.28, 0.52, s.a) * (1.0 - smoothstep(0.60, 0.88, s.a));
	vec3 col = paint_color.rgb * (0.92 + 0.16 * s.r) * (1.0 - edge_ring * 0.18);
	ALBEDO = col;
	ROUGHNESS = 0.12;
	METALLIC = 0.04;
	SPECULAR = 0.88;
	ALPHA = clamp(s.a * opacity, 0.0, 1.0);
}
