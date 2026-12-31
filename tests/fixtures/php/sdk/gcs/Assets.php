<?php

namespace App\Media;

use Google\Cloud\Storage\StorageClient;

class Assets
{
    private StorageClient $storage;

    public function __construct()
    {
        $this->storage = new StorageClient(['projectId' => 'demo-project', 'apiEndpoint' => 'https://storage.example.test']);
    }

    public function save(string $name, string $bytes)
    {
        $bucket = $this->storage->bucket('demo-assets');
        return $bucket->upload($bytes, ['name' => $name]);
    }

    public function read()
    {
        return $this->storage->bucket('demo-assets')->object('reports/2024.pdf')->downloadAsString();
    }

    public function remove(string $name)
    {
        $object = $this->storage->bucket('demo-assets')->object($name);
        $object->delete();
    }

    public function archive(string $name)
    {
        $this->storage->bucket('demo-assets')->object('reports/2024.pdf')->copy('demo-archive', ['name' => 'old/' . $name]);
        $this->storage->bucket('demo-assets')->object($name)->update(['metadata' => ['archived' => 'yes']]);
    }

    public function share(string $name)
    {
        $this->storage->bucket('demo-assets')->object($name)->acl()->add('allUsers', 'READER');
    }

    public function listing()
    {
        foreach ($this->storage->bucket('demo-assets')->objects(['prefix' => 'img/']) as $object) {
            echo $object->name();
        }
        return $this->storage->createBucket('demo-new')->info();
    }

    public function later(string $name, string $bytes)
    {
        $promise = $this->storage->bucket('demo-assets')->uploadAsync($bytes, ['name' => $name]);
        $this->storage->bucket('demo-assets')->iam()->policy();
        $this->storage->bucket('demo-assets')->name();
        $this->storage->bucket('demo-assets')->object($name)->signedUrl(new \DateTime('+1 hour'));
        return $promise->wait();
    }
}
