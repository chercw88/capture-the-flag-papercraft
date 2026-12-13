extends Node

## Main Scene Bootstrapper — mounts MatchController, GameHUD, and MenuController.

func _ready() -> void:
	var match_ctrl := MatchController.new()
	match_ctrl.name = "MatchController"
	add_child(match_ctrl)

	var hud := GameHUD.new()
	hud.name = "GameHUD"
	add_child(hud)
	hud.setup(match_ctrl)

	var menus := MenuController.new()
	menus.name = "MenuController"
	add_child(menus)
	menus.setup(match_ctrl)
