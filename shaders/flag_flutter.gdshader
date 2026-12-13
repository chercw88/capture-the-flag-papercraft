shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform vec4 flag_color : source_color = vec4(0.91, 0.29, 0.26, 1.0);
uniform vec4 stripe_color : source_color = vec4(0.99, 0.96, 0.90, 1.0);
uniform sampler2D paper_albedo_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D paper_normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;
uniform float wave_speed = 4.6;
uniform float wave_amp = 0.13;

void vertex() {
	float pin = clamp(UV.x, 0.0, 1.0);
	float w1 = sin(TIME * wave_speed - pin * 6.2 + UV.y * 1.4);
	float w2 = cos(TIME * wave_speed * 1.65 - pin * 9.5) * 0.35;
	// Pin the left edge to the flagpole (pin^1.35) while fluttering the swallowtail tip!
	VERTEX.z += (w1 + w2) * wave_amp * pow(pin, 1.35);
	VERTEX.y += sin(TIME * wave_speed * 0.8 - pin * 4.0) * 0.03 * pin;
}

void fragment() {
	vec3 grain = texture(paper_albedo_tex, UV * vec2(2.4, 1.4)).rgb;
	// Crisp stitched cream paper border & bold team chevron stripe on the pennant!
	float border = step(0.90, UV.y) + step(UV.y, 0.10) + step(UV.x, 0.06);
	float chevron = smoothstep(0.06, 0.04, abs(UV.x - 0.36 - abs(UV.y - 0.5) * 0.28));
	float pattern = clamp(border + chevron, 0.0, 1.0);

	vec3 col = mix(flag_color.rgb, stripe_color.rgb, pattern * 0.92);
	col *= mix(vec3(1.0), grain * 1.06, 0.26);

	ALBEDO = col;
	ROUGHNESS = 0.86;
	SPECULAR = 0.28;
	NORMAL_MAP = texture(paper_normal_tex, UV * vec2(2.4, 1.4)).rgb;
	NORMAL_MAP_DEPTH = 0.45;
	// Paper translucency glow when sunlit from behind!
	BACKLIGHT = flag_color.rgb * 0.42;
}
