package com.example.notes

import okhttp3.OkHttpClient
import okhttp3.Request

// `open` is a modifier that is also a name here: a function, a state flag and a constructor parameter
open class Panel(
    open: () -> Unit,
) {
    var open = false

    fun open(id: String) {
        open = true
    }
}

class Drawer(private val client: OkHttpClient) : Panel({}) {
    fun show(id: String) {
        open(id)
        client.newCall(Request.Builder().url("https://api.example-notes.com/v1/notes/$id").build()).execute()
    }

    fun toggle(items: List<String>) {
        items.forEach { open(it) }
        val req = Request.Builder().url("https://api.example-notes.com/v1/drawer?state=open").build()
        client.newCall(req).execute()
    }
}
